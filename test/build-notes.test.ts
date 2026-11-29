import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./helpers/sqliteD1";
import UsersDB, { BuildNotesDB } from "../worker/db";
import { buildNotesHandler } from "../worker/api/buildNotes";

const MIGRATIONS = [
  "0001_create_tables.sql",
  "0002_api_tokens.sql",
  "0003_unknown_sender_notices.sql",
  "0004_login_codes.sql",
  "0005_build_notes.sql",
  "0006_account_record.sql",
];

async function setup() {
  const db = sqliteD1(MIGRATIONS);
  await new UsersDB(db).addUser({
    email: "ann@example.com",
    login: "claude-ann-abc123",
    access_token: "a",
    access_expires: 0,
    refresh_token: "r",
    refresh_expires: null,
    session_id: "sid-1",
  });
  return db;
}

const req = (method: string, body?: object, sid = "sid-1") =>
  new Request("https://dearkarl.com/api/build-notes", {
    method,
    headers: { Cookie: `sid=${sid}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

describe("/api/build-notes", () => {
  it("starts off, turns on and off from the account page", async () => {
    const db = await setup();
    expect(await (await buildNotesHandler(req("GET"), db)).json()).toEqual({ subscribed: false });
    expect(await (await buildNotesHandler(req("POST", { subscribed: true }), db, () => 42)).json())
      .toEqual({ subscribed: true });
    const row = await db.prepare(`SELECT * FROM build_notes`).first();
    expect(row).toEqual({ email: "ann@example.com", consented_at: 42, source: "account" });
    expect(await (await buildNotesHandler(req("POST", { subscribed: false }), db)).json())
      .toEqual({ subscribed: false });
    expect(await db.prepare(`SELECT * FROM build_notes`).first()).toBeNull();
  });

  it("needs a session", async () => {
    const db = await setup();
    expect((await buildNotesHandler(req("GET", undefined, "nope"), db)).status).toBe(401);
  });

  it("keeps the first consent's time and source", async () => {
    const db = await setup();
    const list = new BuildNotesDB(db);
    await list.subscribe("ann@example.com", "signup", 1);
    await list.subscribe("ann@example.com", "account", 2);
    expect(await db.prepare(`SELECT consented_at, source FROM build_notes`).first())
      .toEqual({ consented_at: 1, source: "signup" });
  });

  it("goes when the account is deleted", async () => {
    const db = await setup();
    await new BuildNotesDB(db).subscribe("ann@example.com", "signup", 1);
    await new UsersDB(db).deleteAccount("ann@example.com");
    expect(await db.prepare(`SELECT * FROM build_notes`).first()).toBeNull();
  });
});
