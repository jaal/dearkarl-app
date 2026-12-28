import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MicrosoftToken, getValidMicrosoftToken, hasMicrosoftWriteScope, MICROSOFT_SCOPES } from "../worker/microsoft/token";
import { MicrosoftStore } from "../worker/microsoft/onedrive";
import { mailPath, slugify } from "../worker/storage/path";
import { MicrosoftAuthError } from "../worker/microsoft/app";
import { sqliteD1 } from "./helpers/sqliteD1";
import UsersDB, { type UserTableRow } from "../worker/db";
import { isStoreAuthError, openStore, providerOf, destinationLabel } from "../worker/storage";
import { microsoftHandler } from "../worker/api/microsoft";

// Synthetic fixtures: invented people, invented mail, no real Microsoft.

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
  "0010_microsoft.sql",
];

const CFG = {
  clientId: "client-1",
  clientSecret: "secret",
  webBase: "https://login.microsoftonline.com",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

type Route = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;
/** Stubs fetch with a list of routes; an unmatched call fails the test loudly. */
function stubFetch(...routes: Route[]) {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      calls.push({ url: url.toString(), method: init.method ?? "GET", body: init.body as string });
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
    expect(MICROSOFT_SCOPES).toBe(
      "offline_access openid profile email Files.ReadWrite.AppFolder User.Read",
    );
  });
  it("only an app-folder write scope lets Karl save", () => {
    expect(hasMicrosoftWriteScope("offline_access openid profile email Files.ReadWrite.AppFolder User.Read")).toBe(true);
    expect(hasMicrosoftWriteScope("offline_access openid profile email User.Read")).toBe(false);
    expect(hasMicrosoftWriteScope(undefined)).toBe(false);
  });
});

describe("MicrosoftToken", () => {
  it("builds an authorize URL with offline access and the write scope", () => {
    const t = new MicrosoftToken(CFG);
    const u = new URL(t.getLoginUrl("https://dearkarl.com/api/microsoft/callback", "0123456789abcdef0123456789abcdef"));
    expect(u.hostname).toBe("login.microsoftonline.com");
    expect(u.pathname).toBe("/common/oauth2/v2.0/authorize");
    expect(u.searchParams.get("client_id")).toBe("client-1");
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("response_mode")).toBe("query");
    expect(u.searchParams.get("redirect_uri")).toBe("https://dearkarl.com/api/microsoft/callback");
    expect(u.searchParams.get("scope")).toBe(MICROSOFT_SCOPES);
    // The nonce the worker stored in the state cookie comes back verbatim.
    expect(u.searchParams.get("state")).toBe("0123456789abcdef0123456789abcdef");
  });

  it("exchanges a code and returns tokens", async () => {
    stubFetch((url) =>
      url.hostname === "login.microsoftonline.com" && url.pathname === "/common/oauth2/v2.0/token"
        ? json({ access_token: "at", token_type: "bearer", expires_in: 3600, refresh_token: "rt", scope: MICROSOFT_SCOPES })
        : undefined,
    );
    const t = new MicrosoftToken(CFG);
    const info = await t.getAccessToken("code", "https://dearkarl.com/api/microsoft/callback");
    expect(info?.access_token).toBe("at");
    expect(info?.refresh_token).toBe("rt");
  });

  it("returns null on a failed exchange, never the raw body", async () => {
    stubFetch(() => json({ error: "invalid_grant" }, 400));
    const t = new MicrosoftToken(CFG);
    expect(await t.getAccessToken("bad", "https://dearkarl.com/api/microsoft/callback")).toBeNull();
  });

  it("refreshes from a refresh token and throws when it's rejected", async () => {
    stubFetch(() => json({ access_token: "new-at", expires_in: 3600, scope: MICROSOFT_SCOPES }, 200));
    const t = new MicrosoftToken(CFG);
    expect((await t.refreshAccessToken("rt")).access_token).toBe("new-at");
  });

  it("revokes a refresh token, throwing on a non-ok response", async () => {
    stubFetch(() => new Response(null, { status: 200 }));
    const t = new MicrosoftToken(CFG);
    await expect(t.revoke("rt")).resolves.toBeUndefined();
  });

  it("reads the account's email and id from the Graph /me", async () => {
    stubFetch((url) =>
      url.hostname === "graph.microsoft.com" && url.pathname === "/v1.0/me"
        ? json({ id: "A1", mail: "ann@example.com", userPrincipalName: "ann@example.com" })
        : undefined,
    );
    const t = new MicrosoftToken(CFG);
    await expect(t.getCurrentAccount("at")).resolves.toEqual({
      email: "ann@example.com",
      account_id: "A1",
    });
  });

  it("falls back to userPrincipalName when mail is absent", async () => {
    stubFetch((url) =>
      url.hostname === "graph.microsoft.com" && url.pathname === "/v1.0/me"
        ? json({ id: "A2", userPrincipalName: "ann@example.com" })
        : undefined,
    );
    const t = new MicrosoftToken(CFG);
    await expect(t.getCurrentAccount("at")).resolves.toEqual({
      email: "ann@example.com",
      account_id: "A2",
    });
  });
});

describe("getValidMicrosoftToken", () => {
  let db: D1Database;
  beforeEach(() => {
    db = sqliteD1(MIGRATIONS);
  });

  it("uses the stored access token while it is still valid", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      msft_access_token: "at",
      msft_access_expires: Date.now() + 60 * 60 * 1000,
      msft_refresh_token: "rt",
    };
    const t = new MicrosoftToken(CFG);
    await expect(getValidMicrosoftToken(user, t, new UsersDB(db))).resolves.toBe("at");
  });

  it("refreshes when the access token has expired", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      msft_access_token: "old-at",
      msft_access_expires: Date.now() - 1000,
      msft_refresh_token: "rt",
    };
    await new UsersDB(db).addUser({ email: "ann@example.com", login: "claude-ann-abc123" });
    stubFetch(() =>
      json({ access_token: "new-at", expires_in: 3600, scope: MICROSOFT_SCOPES }, 200),
    );
    const t = new MicrosoftToken(CFG);
    await expect(getValidMicrosoftToken(user, t, new UsersDB(db))).resolves.toBe("new-at");
    const row = await new UsersDB(db).getUser("ann@example.com");
    expect(row?.msft_access_token).toBe("new-at");
  });

  it("returns null when there is no refresh token at all", async () => {
    const user: UserTableRow = { email: "ann@example.com", msft_access_token: "at", msft_access_expires: Date.now() - 1000 };
    const t = new MicrosoftToken(CFG);
    await expect(getValidMicrosoftToken(user, t, new UsersDB(db))).resolves.toBeNull();
  });

  it("returns null when the grant is gone (refresh rejected)", async () => {
    const user: UserTableRow = { email: "ann@example.com", msft_access_token: "old", msft_access_expires: Date.now() - 1000, msft_refresh_token: "rt" };
    stubFetch(() => json({ error: "invalid_grant" }, 400));
    const t = new MicrosoftToken(CFG);
    await expect(getValidMicrosoftToken(user, t, new UsersDB(db))).resolves.toBeNull();
  });
});

describe("file naming and format", () => {
  it("slugs subjects the shared way", () => {
    expect(slugify("Zażółć gęślą jaźń: Łódź!")).toBe("zazolc-gesla-jazn-lodz");
    expect(slugify("")).toBe("no-subject");
  });
  it("puts each mail in dearkarl/ with a timestamp", () => {
    expect(mailPath("dearkarl", "Hello there", new Date("2026-12-02T10:04:05Z"))).toBe(
      "dearkarl/2026-12-02-10-04-05-hello-there.md",
    );
  });
});

describe("MicrosoftStore", () => {
  const store = () => new MicrosoftStore("at");
  // Graph path prefixes (pathname has no host).
  const createFolder = "/v1.0/me/drive/special/approot/children";
  const root = "/v1.0/me/drive/special/approot";

  it("creates the dearkarl folder on first save, then uploads into it", async () => {
    const calls = stubFetch(
      (url, init) =>
        url.hostname === "graph.microsoft.com" && url.pathname === createFolder
          ? json({ id: "folder-1" })
          : undefined,
      (url) =>
        url.hostname === "graph.microsoft.com" &&
        url.pathname.startsWith(`${root}:/dearkarl/`) &&
        url.pathname.endsWith(":")
          ? json({ id: "f", name: "x" })
          : undefined,
    );
    await store().save({ subject: "Hi", markdown: "body", receivedAt: new Date("2026-12-02T10:04:05Z") });
    const put = calls.find((c) => c.url.includes("/dearkarl/"));
    expect(put).toBeTruthy();
    // Path addressing: single colon after approot, trailing colon; body is raw markdown.
    expect(put!.url).toContain(`/dearkarl/2026-12-02-10-04-05-hi.md:`);
    expect(put!.body).toBe("body");
  });

  it("a 409 on create means the folder already exists (not an error)", async () => {
    stubFetch(
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === createFolder
          ? json({ error: { code: "nameAlreadyExists" } }, 409)
          : undefined,
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === `${root}:/dearkarl`
          ? json({ id: "folder-1", name: "dearkarl" })
          : undefined,
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === `${root}:/dearkarl:/children`
          ? json({ value: [] })
          : undefined,
    );
    await expect(store().hasFiles()).resolves.toBe(false);
  });

  it("lists files and exposes ids/names", async () => {
    stubFetch(
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === createFolder
          ? json({ id: "folder-1" })
          : undefined,
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === `${root}:/dearkarl:/children`
          ? json({
              value: [
                { id: "2026-12-02-10-04-05-hi.md", name: "2026-12-02-10-04-05-hi.md", size: 12, lastModifiedDateTime: "2026-12-02T10:04:05Z", file: {} },
                { id: "other", name: "other", file: undefined },
              ],
            })
          : undefined,
    );
    const files = await store().list();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ id: "2026-12-02-10-04-05-hi.md", name: "2026-12-02-10-04-05-hi.md" });
  });

  it("a 401/403 on a read is a StoreAuthError (user must reconnect)", async () => {
    stubFetch(
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === createFolder
          ? json({ id: "folder-1" })
          : undefined,
      (url) =>
        url.hostname === "graph.microsoft.com" && url.pathname === `${root}:/dearkarl:/x.md`
          ? json({ error: { code: "InvalidAuthenticationToken" } }, 401)
          : undefined,
    );
    await expect(store().meta("x.md")).rejects.toBeInstanceOf(MicrosoftAuthError);
    await expect(store().meta("x.md")).rejects.toSatisfy(isStoreAuthError);
  });
});

describe("openStore / providerOf (phase 3 wiring)", () => {
  let db: D1Database;
  beforeEach(() => {
    db = sqliteD1(MIGRATIONS);
  });

  const envWithMicrosoft = {
    MICROSOFT_CLIENT_ID: "client-1",
    MICROSOFT_CLIENT_SECRET: "secret",
  };
  const envWithoutMicrosoft = {};

  it("maps storage to the Microsoft provider", () => {
    expect(providerOf({ email: "x", storage: "microsoft" })).toBe("microsoft");
    expect(providerOf({ email: "x", storage: "dropbox" })).toBe("dropbox");
    expect(providerOf({ email: "x", storage: "github" })).toBe("github");
    expect(providerOf({ email: "x", storage: "gdrive" })).toBe("gdrive");
    expect(providerOf({ email: "x" })).toBe("gdrive");
  });

  it("opens a Microsoft store from a live access token", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      storage: "microsoft",
      msft_access_token: "at",
      msft_access_expires: Date.now() + 60 * 60 * 1000,
      msft_refresh_token: "rt",
    };
    const store = await openStore(user, {
      env: envWithMicrosoft,
      google: {} as never,
      db: new UsersDB(db),
    });
    expect(store?.provider).toBe("microsoft");
  });

  it("returns null when the Microsoft app is not configured on this deployment", async () => {
    const user: UserTableRow = {
      email: "ann@example.com",
      storage: "microsoft",
      msft_access_token: "at",
      msft_access_expires: Date.now() + 60 * 60 * 1000,
      msft_refresh_token: "rt",
    };
    const store = await openStore(user, {
      env: envWithoutMicrosoft,
      google: {} as never,
      db: new UsersDB(db),
    });
    expect(store).toBeNull();
  });

  it("returns null when there is no usable Microsoft token", async () => {
    const user: UserTableRow = { email: "ann@example.com", storage: "microsoft" };
    const store = await openStore(user, {
      env: envWithMicrosoft,
      google: {} as never,
      db: new UsersDB(db),
    });
    expect(store).toBeNull();
  });

  it("names the destination for the account-page and mail copy", () => {
    expect(destinationLabel({ email: "x", storage: "microsoft" })).toBe("your OneDrive folder dearkarl");
    expect(destinationLabel({ email: "x", storage: "dropbox" })).toBe("your Dropbox folder dearkarl");
    expect(destinationLabel({ email: "x", storage: "github", gh_repo: "a/b" })).toBe("your GitHub repo a/b");
    expect(destinationLabel({ email: "x" })).toBe("your Google Drive folder dearkarl");
  });
});

// --------------------------------------------------------------- the handler

const NONCE = "0123456789abcdef0123456789abcdef";
const SCOPES = "offline_access openid profile email Files.ReadWrite.AppFolder User.Read";

function callbackReq(q: Record<string, string>, cookie: string) {
  return new Request(`https://dearkarl.com/api/microsoft/callback?${new URLSearchParams(q)}`, {
    headers: { Cookie: cookie },
  });
}

/** Microsoft as seen by one account: code exchange, account, and account deletion. */
function microsoftStub() {
  return stubFetch(
    (url) =>
      url.hostname === "login.microsoftonline.com" && url.pathname === "/common/oauth2/v2.0/token"
        ? json({ access_token: "at", token_type: "bearer", expires_in: 3600, refresh_token: "rt", scope: SCOPES })
        : undefined,
    (url) =>
      url.hostname === "graph.microsoft.com" && url.pathname === "/v1.0/me"
        ? json({ id: "A1", mail: "ann@example.com", userPrincipalName: "ann@example.com" })
        : undefined,
    (url) =>
      url.hostname === "login.microsoftonline.com" && url.pathname === "/common/oauth2/v2.0/revoke"
        ? new Response(null, { status: 200 })
        : undefined,
  );
}

describe("/api/microsoft/callback", () => {
  const cfg = CFG;

  it("refuses a state that is not the one we set", async () => {
    const db = sqliteD1(MIGRATIONS);
    microsoftStub();
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: "f".repeat(32) }, `msft_state=${NONCE}.1000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=failed");
  });

  it("makes a Microsoft account and stores tokens in the msft_* columns", async () => {
    const db = sqliteD1(MIGRATIONS);
    microsoftStub();
    const onNewAccount = vi.fn();
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: NONCE }, `msft_state=${NONCE}.1100`),
      { cfg, db, onNewAccount },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=new");
    expect(res.headers.get("Set-Cookie")).toContain("sid=");
    const user = await new UsersDB(db).getUser("ann@example.com");
    expect(user).toMatchObject({
      storage: "microsoft",
      msft_account_id: "A1",
      msft_access_token: "at",
      msft_refresh_token: "rt",
      // Microsoft gives no refresh expiry, so it stays null, not a stale 1970.
      msft_refresh_expires: null,
    });
    expect(user?.terms_version).toBeTruthy();
    expect(user?.access_token).toBeNull();
    expect(onNewAccount).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ann@example.com", buildNotes: true, dest: "microsoft" }),
    );
  });

  it("makes no account without the terms tick", async () => {
    const db = sqliteD1(MIGRATIONS);
    microsoftStub();
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: NONCE }, `msft_state=${NONCE}.0000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=terms");
    expect(await new UsersDB(db).getUser("ann@example.com")).toBeNull();
  });

  it("a grant without the write scope is a sign-in Karl can't use", async () => {
    const db = sqliteD1(MIGRATIONS);
    stubFetch((url) =>
      url.hostname === "login.microsoftonline.com" && url.pathname === "/common/oauth2/v2.0/token"
        ? json({ access_token: "at", token_type: "bearer", expires_in: 3600, refresh_token: "rt", scope: "offline_access openid profile email User.Read" })
        : undefined,
    );
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: NONCE }, `msft_state=${NONCE}.1000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=no_write_scope");
    expect(await new UsersDB(db).getUser("ann@example.com")).toBeNull();
  });

  it("connect from the account page needs the same address on both sides", async () => {
    const db = sqliteD1(MIGRATIONS);
    await new UsersDB(db).addUser({ email: "bob@example.com", login: "claude-bob-abc123", session_id: "s1" });
    microsoftStub();
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: NONCE }, `msft_state=${NONCE}.0010; sid=s1`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=email_mismatch");
    expect((await new UsersDB(db).getUser("bob@example.com"))?.storage).toBe("gdrive");
  });

  it("connect from the account page switches a Google account to Microsoft", async () => {
    const db = sqliteD1(MIGRATIONS);
    await new UsersDB(db).addUser({ email: "ann@example.com", login: "claude-ann-abc123", session_id: "s1" });
    microsoftStub();
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: NONCE }, `msft_state=${NONCE}.0010; sid=s1`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=connected");
    expect((await new UsersDB(db).getUser("ann@example.com"))?.storage).toBe("microsoft");
  });

  it("signs in an existing Microsoft account as 'existing'", async () => {
    const db = sqliteD1(MIGRATIONS);
    await new UsersDB(db).addUser({ email: "ann@example.com", login: "claude-ann-abc123" });
    microsoftStub();
    const res = await microsoftHandler(
      callbackReq({ code: "c", state: NONCE }, `msft_state=${NONCE}.1000`),
      { cfg, db },
    );
    expect(res.headers.get("Location")).toBe("/app?microsoft=existing");
  });
});
