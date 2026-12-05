import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./helpers/sqliteD1";
import UsersDB from "../worker/db";
import { Analytics, hashEmail, workerAnalytics } from "../worker/analytics";
import { analyticsObjectionHandler } from "../worker/api/analyticsObjection";

const MIGRATIONS = [
  "0001_create_tables.sql",
  "0002_api_tokens.sql",
  "0003_unknown_sender_notices.sql",
  "0004_login_codes.sql",
  "0005_build_notes.sql",
  "0006_account_record.sql",
  "0007_storage.sql",
  "0008_analytics_objection.sql",
];
const KEY = "test-key-0123456789";
const ENV = { ANALYTICS_HASH_KEY: KEY, POSTHOG_PERSONAL_API_KEY: "phx_test" };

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

/** Records what would reach PostHog. */
function posthog() {
  const sent: Array<{ url: string; body: any }> = [];
  const pending: Promise<unknown>[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  return { sent, fetcher, waitUntil: (p: Promise<unknown>) => pending.push(p), settle: () => Promise.all(pending) };
}

const req = (method: string, body?: object, sid = "sid-1") =>
  new Request("https://dearkarl.com/api/analytics-objection", {
    method,
    headers: { Cookie: `sid=${sid}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

describe("/api/analytics-objection", () => {
  it("starts off, records the objection, and clears it again", async () => {
    const db = await setup();
    expect(await (await analyticsObjectionHandler(req("GET"), db)).json()).toEqual({ objected: false });

    const res = await analyticsObjectionHandler(req("POST", { objected: true }), db, undefined, () => 42);
    expect(await res.json()).toEqual({ objected: true });
    expect(await db.prepare(`SELECT analytics_objected_at FROM users`).first()).toEqual({
      analytics_objected_at: 42,
    });
    expect(await (await analyticsObjectionHandler(req("GET"), db)).json()).toEqual({ objected: true });

    // Ticking again keeps the first time.
    await analyticsObjectionHandler(req("POST", { objected: true }), db, undefined, () => 99);
    expect(await db.prepare(`SELECT analytics_objected_at FROM users`).first()).toEqual({
      analytics_objected_at: 42,
    });

    expect(await (await analyticsObjectionHandler(req("POST", { objected: false }), db)).json())
      .toEqual({ objected: false });
    expect(await db.prepare(`SELECT analytics_objected_at FROM users`).first()).toEqual({
      analytics_objected_at: null,
    });
  });

  it("needs a session and a well-formed body", async () => {
    const db = await setup();
    expect((await analyticsObjectionHandler(req("GET", undefined, "nope"), db)).status).toBe(401);
    expect((await analyticsObjectionHandler(req("POST", { objected: "yes" }), db)).status).toBe(404);
    expect((await analyticsObjectionHandler(req("DELETE"), db)).status).toBe(404);
  });

  it("objecting asks PostHog once to delete past events, and reports nothing itself", async () => {
    const db = await setup();
    const ph = posthog();
    const analytics = new Analytics(ENV, ph.waitUntil, ph.fetcher);
    await analyticsObjectionHandler(req("POST", { objected: true }), db, analytics);
    await analyticsObjectionHandler(req("POST", { objected: true }), db, analytics);
    await analyticsObjectionHandler(req("POST", { objected: false }), db, analytics);
    await ph.settle();
    expect(ph.sent).toEqual([
      {
        url: "https://eu.posthog.com/api/projects/319553/persons/bulk_delete/",
        body: { distinct_ids: [await hashEmail(KEY, "ann@example.com")], delete_events: true },
      },
    ]);
  });

  it("the worker's analytics stops account events once the box is ticked", async () => {
    const db = await setup();
    const env = { ...ENV, DB: db } as unknown as Env;

    // workerAnalytics sends through the global fetch: record it instead.
    const events: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      events.push(JSON.parse(String(init.body)).event);
      return new Response("{}");
    }) as typeof fetch;
    try {
      const before = posthog();
      workerAnalytics(env, before.waitUntil).account("ann@example.com", "address_changed", {});
      await before.settle();
      expect(events).toEqual(["address_changed"]);

      await new UsersDB(db).setAnalyticsObjected("ann@example.com", true, 1);
      const after = posthog();
      const a = workerAnalytics(env, after.waitUntil);
      a.account("Ann@Example.com", "address_changed", {});
      a.anonymous("server_error", { error_class: "unknown", route: "app" });
      await after.settle();
      expect(events).toEqual(["address_changed", "server_error"]);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("goes with the account", async () => {
    const db = await setup();
    const users = new UsersDB(db);
    await users.setAnalyticsObjected("ann@example.com", true, 1);
    expect(await users.isAnalyticsObjected("ann@example.com")).toBe(true);
    await users.deleteAccount("ann@example.com");
    expect(await users.isAnalyticsObjected("ann@example.com")).toBe(false);
  });
});
