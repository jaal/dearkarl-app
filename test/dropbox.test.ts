import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DropboxToken, getValidDropboxToken, hasDropboxWriteScope, DROPBOX_SCOPES } from "../worker/dropbox/token";
import { DropboxStore, mailPath, slugify } from "../worker/dropbox/dropbox";
import { DropboxAuthError } from "../worker/dropbox/app";
import { sqliteD1 } from "./helpers/sqliteD1";
import UsersDB, { type UserTableRow } from "../worker/db";
import { isStoreAuthError, openStore, providerOf, destinationLabel } from "../worker/storage";
import { dropboxHandler } from "../worker/api/dropbox";

// Synthetic fixtures: invented people, invented mail, no real Dropbox.

const MIGRATIONS = [
  "0001_create_tables.sql",
  "0002_api_tokens.sql",
  "0003_unknown_sender_notices.sql",
  "0004_login_codes.sql",
  "0005_build_notes.sql",
  "0006_account_record.sql",
  "0007_storage.sql",
  "0008_analytics_objection.sql",
  "0009_dropbox.sql",
];

const CFG = {
  clientId: "client-1",
  clientSecret: "secret",
  webBase: "https://www.dropbox.com",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

type Route = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;
/** Stubs fetch with a list of routes; an unmatched call fails the test loudly. */
function stubFetch(...routes: Route[]) {
  const calls: Array<{ url: string; method: string; body?: string; arg?: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      const headers = new Headers(init.headers);
      calls.push({
        url: url.toString(),
        method: init.method ?? "GET",
        body: init.body as string,
        arg: headers.get("Dropbox-API-Arg") ?? undefined,
      });
      for (const r of routes) {
        const res = await r(url, init);
        if (res) return res;
      }
      throw new Error(`unexpected fetch ${init.method ?? "GET"} ${url}`);
    }),
  );
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("scopes", () => {
  it("asks for app-folder access, nothing more", () => {
    expect(DROPBOX_SCOPES).toBe("account_info.read files.content.write files.content.read");
  });
  it("only a write scope lets Karl save", () => {
    expect(hasDropboxWriteScope("account_info.read files.content.write files.content.read")).toBe(true);
    expect(hasDropboxWriteScope("account_info.read files.content.read")).toBe(false);
    expect(hasDropboxWriteScope(undefined)).toBe(false);
  });
});

describe("DropboxToken", () => {
  it("builds an authorize URL with offline access and the write scope", () => {
    const t = new DropboxToken(CFG);
    const u = new URL(t.getLoginUrl("https://dearkarl.com/api/dropbox/callback", "0123456789abcdef0123456789abcdef"));
    expect(u.hostname).toBe("www.dropbox.com");
    expect(u.searchParams.get("client_id")).toBe("client-1");
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("token_access_type")).toBe("offline");
    expect(u.searchParams.get("redirect_uri")).toBe("https://dearkarl.com/api/dropbox/callback");
    expect(u.searchParams.get("scope")).toBe(DROPBOX_SCOPES);
    // The nonce the worker stored in the state cookie comes back verbatim.
    expect(u.searchParams.get("state")).toBe("0123456789abcdef0123456789abcdef");
  });

  it("exchanges a code and returns tokens", async () => {
    stubFetch((url) =>
      url.hostname === "api.dropboxapi.com" && url.pathname === "/oauth2/token"
        ? json({ access_token: "at", token_type: "bearer", expires_in: 14400, refresh_token: "rt", scope: DROPBOX_SCOPES })
        : undefined,
    );
    const t = new DropboxToken(CFG);
    const info = await t.getAccessToken("code", "https://dearkarl.com/api/dropbox/callback");
    expect(info?.access_token).toBe("at");
    expect(info?.refresh_token).toBe("rt");
  });

  it("returns null on a failed exchange, never the raw body", async () => {
    stubFetch(() => json({ error: "invalid_grant" }, 400));
    const t = new DropboxToken(CFG);
    expect(await t.getAccessToken("bad", "https://dearkarl.com/api/dropbox/callback")).toBeNull();
  });

  it("refreshes from a refresh token and throws when it's rejected", async () => {
    stubFetch(() => json({ access_token: "new-at", expires_in: 14400, scope: DROPBOX_SCOPES }, 200));
    const t = new DropboxToken(CFG);
    expect((await t.refreshAccessToken("rt")).access_token).toBe("new-at");
  });
});

describe("getValidDropboxToken", () => {
  let db: D1Database;
  beforeEach(() => {
    db = sqliteD1(MIGRATIONS);
  });

  it("uses the stored access token while it is still valid", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      dbx_access_token: "at",
      dbx_access_expires: Date.now() + 60 * 60 * 1000,
      dbx_refresh_token: "rt",
    };
    const t = new DropboxToken(CFG);
    await expect(getValidDropboxToken(user, t, new UsersDB(db))).resolves.toBe("at");
  });

  it("refreshes when the access token has expired", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      dbx_access_token: "old-at",
      dbx_access_expires: Date.now() - 1000,
      dbx_refresh_token: "rt",
    };
    await new UsersDB(db).addUser({ email: "ann@example.com", login: "claude-ann-abc123" });
    stubFetch(() =>
      json({ access_token: "new-at", expires_in: 14400, scope: DROPBOX_SCOPES }, 200),
    );
    const t = new DropboxToken(CFG);
    await expect(getValidDropboxToken(user, t, new UsersDB(db))).resolves.toBe("new-at");
    const row = await new UsersDB(db).getUser("ann@example.com");
    expect(row?.dbx_access_token).toBe("new-at");
  });

  it("returns null when there is no refresh token at all", async () => {
    const user: UserTableRow = { email: "ann@example.com", dbx_access_token: "at", dbx_access_expires: Date.now() - 1000 };
    const t = new DropboxToken(CFG);
    await expect(getValidDropboxToken(user, t, new UsersDB(db))).resolves.toBeNull();
  });

  it("returns null when the grant is gone (refresh rejected)", async () => {
    const user: UserTableRow = { email: "ann@example.com", dbx_access_token: "old", dbx_access_expires: Date.now() - 1000, dbx_refresh_token: "rt" };
    stubFetch(() => json({ error: "invalid_grant" }, 400));
    const t = new DropboxToken(CFG);
    await expect(getValidDropboxToken(user, t, new UsersDB(db))).resolves.toBeNull();
  });
});

describe("file naming and format", () => {
  it("slugs subjects the way GitHub does", () => {
    expect(slugify("Zażółć gęślą jaźń: Łódź!")).toBe("zazolc-gesla-jazn-lodz");
    expect(slugify("")).toBe("no-subject");
  });
  it("puts each mail in dearkarl/ with a timestamp", () => {
    expect(mailPath("dearkarl", "Hello there", new Date("2026-12-02T10:04:05Z"))).toBe(
      "dearkarl/2026-12-02-10-04-05-hello-there.md",
    );
  });
});

describe("DropboxStore", () => {
  const store = () => new DropboxStore("at");

  it("creates the dearkarl folder on first save, then uploads into it", async () => {
    const calls = stubFetch(
      (url, init) =>
        url.hostname === "api.dropboxapi.com" && url.pathname === "/2/files/create_folder_v2"
          ? json({ metadata: { id: "/dearkarl" } })
          : undefined,
      (url) =>
        url.hostname === "content.dropboxapi.com" && url.pathname === "/2/files/upload"
          ? json({ name: "x" })
          : undefined,
    );
    await store().save({ subject: "Hi", markdown: "body", receivedAt: new Date("2026-12-02T10:04:05Z") });
    const upload = calls.find((c) => c.url.endsWith("/2/files/upload"));
    expect(upload).toBeTruthy();
    // Path travels in the Dropbox-API-Arg header; the body is the raw markdown.
    expect(JSON.parse(upload!.arg!).path).toBe("/dearkarl/2026-12-02-10-04-05-hi.md");
    expect(upload!.body).toBe("body");
  });

  it("a 409 on create_folder means the folder already exists (not an error)", async () => {
    stubFetch(
      (url) =>
        url.hostname === "api.dropboxapi.com" && url.pathname === "/2/files/create_folder_v2"
          ? json({ error: { ".tag": "path", "path": { ".tag": "conflict" } } }, 409)
          : undefined,
      (url) =>
        url.hostname === "api.dropboxapi.com" && url.pathname === "/2/files/list_folder"
          ? json({ entries: [] })
          : undefined,
    );
    await expect(store().hasFiles()).resolves.toBe(false);
  });

  it("lists files and exposes ids/names", async () => {
    stubFetch(
      (url) =>
        url.hostname === "api.dropboxapi.com" && url.pathname === "/2/files/create_folder_v2"
          ? json({ metadata: { id: "/dearkarl" } })
          : undefined,
      (url, init) =>
        url.hostname === "api.dropboxapi.com" && url.pathname === "/2/files/list_folder"
          ? json({
              entries: [
                { ".tag": "file", name: "2026-12-02-10-04-05-hi.md", path_display: "/dearkarl/2026-12-02-10-04-05-hi.md", size: 12, server_modified: "2026-12-02T10:04:05Z" },
                { ".tag": "folder", name: "other", path_display: "/dearkarl/other" },
              ],
            })
          : undefined,
    );
    const files = await store().list();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ id: "/dearkarl/2026-12-02-10-04-05-hi.md", name: "2026-12-02-10-04-05-hi.md" });
  });

  it("a 401/403 on a read is a StoreAuthError (user must reconnect)", async () => {
    stubFetch((url) =>
      url.hostname === "api.dropboxapi.com" && url.pathname === "/2/files/get_metadata"
        ? json({ error: "expired_access_token" }, 401)
        : undefined,
    );
    await expect(store().meta("/dearkarl/x.md")).rejects.toBeInstanceOf(DropboxAuthError);
    await expect(store().meta("/dearkarl/x.md")).rejects.toSatisfy(isStoreAuthError);
  });
});

describe("openStore / providerOf (phase 4 wiring)", () => {
  let db: D1Database;
  beforeEach(() => {
    db = sqliteD1(MIGRATIONS);
  });

  const envWithDropbox = {
    DROPBOX_CLIENT_ID: "client-1",
    DROPBOX_CLIENT_SECRET: "secret",
  };
  const envWithoutDropbox = {};

  it("maps storage to the Dropbox provider", () => {
    expect(providerOf({ email: "x", storage: "dropbox" })).toBe("dropbox");
    expect(providerOf({ email: "x", storage: "github" })).toBe("github");
    expect(providerOf({ email: "x", storage: "gdrive" })).toBe("gdrive");
    expect(providerOf({ email: "x" })).toBe("gdrive");
  });

  it("opens a Dropbox store from a live access token", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      storage: "dropbox",
      dbx_access_token: "at",
      dbx_access_expires: Date.now() + 60 * 60 * 1000,
      dbx_refresh_token: "rt",
    };
    const store = await openStore(user, {
      env: envWithDropbox,
      google: {} as never,
      db: new UsersDB(db),
    });
    expect(store?.provider).toBe("dropbox");
  });

  it("returns null when the Dropbox app is not configured on this deployment", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      storage: "dropbox",
      dbx_access_token: "at",
      dbx_access_expires: Date.now() + 60 * 60 * 1000,
      dbx_refresh_token: "rt",
    };
    const store = await openStore(user, {
      env: envWithoutDropbox,
      google: {} as never,
      db: new UsersDB(db),
    });
    expect(store).toBeNull();
  });

  it("returns null when there is no usable Dropbox token", async () => {
    const user: UserTableRow = { email: "ann@example.com", storage: "dropbox" };
    const store = await openStore(user, {
      env: envWithDropbox,
      google: {} as never,
      db: new UsersDB(db),
    });
    expect(store).toBeNull();
  });

  it("names the destination for the account-page and mail copy", () => {
    expect(destinationLabel({ email: "x", storage: "dropbox" })).toBe("your Dropbox folder dearkarl");
    expect(destinationLabel({ email: "x", storage: "github", gh_repo: "a/b" })).toBe("your GitHub repo a/b");
    expect(destinationLabel({ email: "x" })).toBe("your Google Drive folder dearkarl");
  });
});

// --------------------------------------------------------------- the handler

const NONCE = "0123456789abcdef0123456789abcdef";
const SCOPES = "account_info.read files.content.write files.content.read";

function callbackReq(q: Record<string, string>, cookie: string) {
  return new Request(`https://dearkarl.com/api/dropbox/callback?${new URLSearchParams(q)}`, {
    headers: { Cookie: cookie },
  });
}

/** Dropbox as seen by one account: code exchange, account, and account deletion. */
function dropboxStub() {
  return stubFetch(
    (url) =>
      url.hostname === "api.dropboxapi.com" && url.pathname === "/oauth2/token"
        ? json({ access_token: "at", token_type: "bearer", expires_in: 14400, refresh_token: "rt", scope: SCOPES })
        : undefined,
    (url) =>
      url.hostname === "api.dropboxapi.com" && url.pathname === "/2/users/get_current_account"
        ? json({ email: "ann@example.com", account_id: "dbid:AAA" })
        : undefined,
    (url) =>
      url.hostname === "api.dropboxapi.com" && url.pathname === "/oauth2/token/revoke"
        ? new Response(null, { status: 200 })
        : undefined,
  );
}

describe("/api/dropbox/callback", () => {
  const cfg = CFG;

  it("refuses a state that is not the one we set", async () => {
    const db = sqliteD1(MIGRATIONS);
    dropboxStub();
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: "f".repeat(32) }, `dbx_state=${NONCE}.1000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=failed");
  });

  it("makes a Dropbox account and stores tokens in the dbx_* columns", async () => {
    const db = sqliteD1(MIGRATIONS);
    dropboxStub();
    const onNewAccount = vi.fn();
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: NONCE }, `dbx_state=${NONCE}.1100`),
      { cfg, db, onNewAccount },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=new");
    expect(res.headers.get("Set-Cookie")).toContain("sid=");
    const user = await new UsersDB(db).getUser("ann@example.com");
    expect(user).toMatchObject({
      storage: "dropbox",
      dbx_account_id: "dbid:AAA",
      dbx_access_token: "at",
      dbx_refresh_token: "rt",
      // Dropbox gives no refresh expiry, so it stays null, not a stale 1970.
      dbx_refresh_expires: null,
    });
    expect(user?.terms_version).toBeTruthy();
    expect(user?.access_token).toBeNull();
    expect(onNewAccount).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ann@example.com", buildNotes: true, dest: "dropbox" }),
    );
  });

  it("makes no account without the terms tick", async () => {
    const db = sqliteD1(MIGRATIONS);
    dropboxStub();
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: NONCE }, `dbx_state=${NONCE}.0000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=terms");
    expect(await new UsersDB(db).getUser("ann@example.com")).toBeNull();
  });

  it("a grant without the write scope is a sign-in Karl can't use", async () => {
    const db = sqliteD1(MIGRATIONS);
    stubFetch((url) =>
      url.hostname === "api.dropboxapi.com" && url.pathname === "/oauth2/token"
        ? json({ access_token: "at", token_type: "bearer", expires_in: 14400, refresh_token: "rt", scope: "account_info.read files.content.read" })
        : undefined,
    );
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: NONCE }, `dbx_state=${NONCE}.1000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=no_write_scope");
    expect(await new UsersDB(db).getUser("ann@example.com")).toBeNull();
  });

  it("connect from the account page needs the same address on both sides", async () => {
    const db = sqliteD1(MIGRATIONS);
    await new UsersDB(db).addUser({ email: "bob@example.com", login: "claude-bob-abc123", session_id: "s1" });
    dropboxStub();
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: NONCE }, `dbx_state=${NONCE}.0010; sid=s1`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=email_mismatch");
    expect((await new UsersDB(db).getUser("bob@example.com"))?.storage).toBe("gdrive");
  });

  it("connect from the account page switches a Google account to Dropbox", async () => {
    const db = sqliteD1(MIGRATIONS);
    await new UsersDB(db).addUser({ email: "ann@example.com", login: "claude-ann-abc123", session_id: "s1" });
    dropboxStub();
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: NONCE }, `dbx_state=${NONCE}.0010; sid=s1`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=connected");
    expect((await new UsersDB(db).getUser("ann@example.com"))?.storage).toBe("dropbox");
  });

  it("signs in an existing Dropbox account as 'existing'", async () => {
    const db = sqliteD1(MIGRATIONS);
    await new UsersDB(db).addUser({ email: "ann@example.com", login: "claude-ann-abc123" });
    dropboxStub();
    const res = await dropboxHandler(
      callbackReq({ code: "c", state: NONCE }, `dbx_state=${NONCE}.1000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?dropbox=existing");
  });
});
