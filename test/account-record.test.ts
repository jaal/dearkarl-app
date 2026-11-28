import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sqliteD1 } from "./helpers/sqliteD1";
import UsersDB, { BuildNotesDB } from "../worker/db";

const BEFORE = [
  "0001_create_tables.sql",
  "0002_api_tokens.sql",
  "0003_unknown_sender_notices.sql",
  "0004_login_codes.sql",
  "0005_build_notes.sql",
];
const ALL = [...BEFORE, "0006_account_record.sql"];

const ann = {
  email: "ann@example.com",
  login: "claude-ann-abc123",
  access_token: "a",
  access_expires: 0,
  refresh_token: "r",
  refresh_expires: null,
  session_id: "sid-1",
};
const DAY = Date.UTC(2026, 10, 28, 12);

describe("0006 account record", () => {
  it("gives accounts made before it a random id, and leaves their dates unknown", async () => {
    const db = sqliteD1(BEFORE);
    for (const [email, login] of [["old@example.com", "claude-old-aaa111"], ["two@example.com", "claude-two-bbb222"]])
      await db.prepare(`INSERT INTO users (email, login) VALUES (?, ?)`).bind(email, login).run();

    await db.exec(readFileSync(resolve(process.cwd(), "migrations/0006_account_record.sql"), "utf8"));

    const rows = (await db.prepare(`SELECT * FROM users`).all<Record<string, unknown>>()).results;
    for (const r of rows) {
      expect(r.user_id).toMatch(/^[0-9a-f]{32}$/);
      expect(r.created_at).toBeNull();
      expect(r.terms_accepted_at).toBeNull();
    }
    expect(rows[0].user_id).not.toBe(rows[1].user_id);
  });

  it("keeps a trace without the address when an account is deleted: id and days, no address", async () => {
    const db = sqliteD1(ALL);
    const users = new UsersDB(db);
    await users.addUser({ ...ann, user_id: "u-1", created_at: DAY, terms_accepted_at: DAY, terms_version: "2026-11-25" });
    await new BuildNotesDB(db).subscribe(ann.email, "signup", DAY);

    await users.deleteAccount(ann.email);

    const trace = await db.prepare(`SELECT * FROM deleted_accounts`).all();
    expect(trace.results).toEqual([
      { user_id: "u-1", created_on: "2026-11-28", deleted_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    ]);
    expect(JSON.stringify(trace.results)).not.toContain("ann");
    expect(await db.prepare(`SELECT * FROM users`).first()).toBeNull();
    expect(await db.prepare(`SELECT * FROM build_notes`).first()).toBeNull();
  });

  it("drops traces older than two years when the next account is deleted", async () => {
    const db = sqliteD1(ALL);
    await db.prepare(`INSERT INTO deleted_accounts VALUES ('old', '2020-01-01', '2021-01-01')`).run();
    await db.prepare(`INSERT INTO deleted_accounts VALUES ('recent', '2026-01-01', date('now', '-1 year'))`).run();
    const users = new UsersDB(db);
    await users.addUser({ ...ann, user_id: "u-1" });
    await users.deleteAccount(ann.email);
    const ids = (await db.prepare(`SELECT user_id FROM deleted_accounts ORDER BY user_id`).all<{ user_id: string }>())
      .results.map((r) => r.user_id);
    expect(ids).toEqual(["recent", "u-1"]);
  });

  it("records terms acceptance once, keeping the first", async () => {
    const db = sqliteD1(ALL);
    const users = new UsersDB(db);
    await users.addUser({ ...ann, user_id: "u-1" });
    await users.recordTermsAcceptance(ann.email, "2026-11-25", 1);
    await users.recordTermsAcceptance(ann.email, "2027-01-01", 2);
    expect(await db.prepare(`SELECT terms_accepted_at, terms_version FROM users`).first())
      .toEqual({ terms_accepted_at: 1, terms_version: "2026-11-25" });
  });

  it("shows each account with its build-notes consent in the accounts view", async () => {
    const db = sqliteD1(ALL);
    await new UsersDB(db).addUser({ ...ann, user_id: "u-1", created_at: DAY });
    await new BuildNotesDB(db).subscribe(ann.email, "account", 7);
    expect(await db.prepare(`SELECT user_id, created_at, build_notes_since, build_notes_source FROM accounts`).first())
      .toEqual({ user_id: "u-1", created_at: DAY, build_notes_since: 7, build_notes_source: "account" });
  });
});
