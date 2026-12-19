import { beforeEach, describe, expect, it } from "vitest";
import { sqliteD1 } from "./helpers/sqliteD1";
import { readReviewer, reviewerLoginHandler, sha256Hex } from "../worker/api/reviewerLogin";

// The app reviewer's password login (dearkarl-lab/docs/reviewer-login.md).
// Invented account and password; nothing here is a real credential.
const REVIEWER = "review@example.com";
const PASSWORD = "correct-horse-battery-staple-0123";
let db: D1Database;
let secret: string | undefined;

const url = "https://dearkarl.com/api/login/password";
const login = (body: unknown) =>
  reviewerLoginHandler(
    new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { DB: db, REVIEWER_LOGIN: secret },
  );
const available = async () =>
  ((await (await reviewerLoginHandler(new Request(url), { DB: db, REVIEWER_LOGIN: secret })).json()) as {
    available: boolean;
  }).available;
const sidOf = async (email: string) =>
  (await db.prepare(`SELECT session_id FROM users WHERE email = ?`).bind(email).first<{ session_id: string }>())!
    .session_id;

beforeEach(async () => {
  db = sqliteD1(["0001_create_tables.sql", "0002_api_tokens.sql", "0004_login_codes.sql"]);
  for (const email of [REVIEWER, "ania@example.com"])
    await db
      .prepare(`INSERT INTO users (email, login, refresh_token, session_id) VALUES (?, ?, ?, ?)`)
      .bind(email, `claude-${email.split("@")[0]}-x7k2m9`, "rt", "old-sid")
      .run();
  secret = `${REVIEWER} ${await sha256Hex(PASSWORD)}`;
});

describe("reviewer password login", () => {
  it("logs the reviewer in with a session cookie", async () => {
    const res = await login({ email: " Review@Example.com ", password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("Set-Cookie")!;
    expect(cookie).toContain("HttpOnly");
    const sid = /sid=([^;]+)/.exec(cookie)![1];
    expect(await sidOf(REVIEWER)).toBe(sid);
  });

  it("refuses a wrong password, and another account's email, the same way", async () => {
    const wrongPassword = await login({ email: REVIEWER, password: "nope" });
    const otherAccount = await login({ email: "ania@example.com", password: PASSWORD });
    for (const res of [wrongPassword, otherAccount]) {
      expect(res.status).toBe(400);
      expect(res.headers.get("Set-Cookie")).toBeNull();
    }
    expect(await wrongPassword.text()).toBe(await otherAccount.text());
    expect(await sidOf("ania@example.com")).toBe("old-sid");
  });

  it("does not exist while the secret is unset or malformed", async () => {
    for (const s of [undefined, "", REVIEWER, `${REVIEWER} not-a-hash`]) {
      secret = s;
      expect(await available()).toBe(false);
      const res = await login({ email: REVIEWER, password: PASSWORD });
      expect(res.status).toBe(404);
    }
  });

  it("says it is available only while the secret is set", async () => {
    expect(await available()).toBe(true);
  });

  it("does not make an account that does not exist", async () => {
    await db.prepare(`DELETE FROM users WHERE email = ?`).bind(REVIEWER).run();
    const res = await login({ email: REVIEWER, password: PASSWORD });
    expect(res.status).toBe(400);
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it("rejects a body without a password", async () => {
    expect((await login({ email: REVIEWER })).status).toBe(404);
  });
});

describe("readReviewer", () => {
  it("parses '<email> <sha256 hex>' and nothing else", async () => {
    const hash = await sha256Hex("x");
    expect(readReviewer(`A@B.co ${hash.toUpperCase()}`)).toEqual({ email: "a@b.co", hash });
    expect(readReviewer(`a@b.co ${hash} extra`)).toBeNull();
    expect(readReviewer(`not-an-email ${hash}`)).toBeNull();
  });
});
