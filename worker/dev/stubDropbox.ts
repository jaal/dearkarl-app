/**
 * Local stand-in for Dropbox (phase 8), the Dropbox half of dev/stub.ts: the
 * authorize page the browser visits, and the API the worker calls through the
 * wrapped fetch. Same rules as the Google and GitHub stubs: on only with
 * GOOGLE_STUB=1 on localhost; the product code runs unchanged.
 *
 * Pages (DROPBOX_WEB_BASE points here):
 *   /api/stub/dropbox/oauth2/authorize   "Allow DearKarl" (email)
 * Controls:
 *   POST /api/stub/dropbox/expire  {email}   revoke the grant (e2e)
 *   POST /api/stub/dropbox/restore {email}   give it back (e2e)
 */

type DbxAccount = {
  email: string;
  account_id: string;
  /** False once the grant is revoked: every call fails, refresh included. */
  connected: boolean;
  /** dearkarl folder created? */
  hasFolder: boolean;
  /** dropbox path (`/dearkarl/...`) → content. */
  files: Map<string, string>;
};

/** The same scope set the worker asks for (worker/dropbox/token.ts). */
const SCOPE = "account_info.read files.content.write files.content.read";

const dbx = {
  accounts: new Map<string, DbxAccount>(),
  nextId: 1000,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
const rand = () => crypto.randomUUID().split("-")[0];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function account(email: string): DbxAccount {
  let a = dbx.accounts.get(email);
  if (!a) {
    a = {
      email,
      account_id: `dbid:stub-${dbx.nextId++}`,
      connected: true,
      hasFolder: false,
      files: new Map(),
    };
    dbx.accounts.set(email, a);
  }
  return a;
}

/** Tokens carry the account email, so no token table is needed. */
const accessToken = (email: string) => `stub-dbxat.${b64(email)}.${rand()}`;
const refreshToken = (email: string) => `stub-dbxrt.${b64(email)}`;
function emailOf(token: string | null | undefined): string | null {
  const m = /^stub-dbx(?:at|rt)\.([^.]+)/.exec(token ?? "");
  return m ? unb64(m[1]) : null;
}
function bearerEmail(init?: RequestInit): string | null {
  const h = new Headers(init?.headers);
  return emailOf(h.get("Authorization")?.replace(/^Bearer\s+/i, ""));
}

function tokenResponse(a: DbxAccount, withRefresh: boolean) {
  return json({
    access_token: accessToken(a.email),
    token_type: "bearer",
    expires_in: 14400,
    ...(withRefresh ? { refresh_token: refreshToken(a.email) } : {}),
    scope: SCOPE,
    account_id: a.account_id,
  });
}

const fileMeta = (p: string, content: string) => ({
  ".tag": "file",
  name: p.split("/").pop() ?? p,
  path_display: p,
  path_lower: p.toLowerCase(),
  size: new TextEncoder().encode(content).length,
  server_modified: new Date().toISOString(),
});

/** The API side: api.dropboxapi.com and content.dropboxapi.com. */
export async function fakeDropbox(url: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const path = url.pathname;

  // Token endpoints need no bearer; they carry the code / refresh token.
  if (url.hostname === "api.dropboxapi.com" && path === "/oauth2/token") {
    const form = new URLSearchParams(String(init?.body ?? ""));
    if (form.get("grant_type") === "authorization_code") {
      const m = /^dbxstub:(.+)$/.exec(form.get("code") ?? "");
      if (!m) return json({ error: "invalid_grant" }, 400);
      const who = m[1].trim().toLowerCase();
      const a = account(who);
      a.connected = true; // a fresh consent renews access
      return tokenResponse(a, true);
    }
    if (form.get("grant_type") === "refresh_token") {
      const email = emailOf(form.get("refresh_token"));
      const a = email ? dbx.accounts.get(email) : undefined;
      if (!a || !a.connected) return json({ error: "invalid_grant" }, 400);
      return tokenResponse(a, false);
    }
    return json({ error: "unsupported_grant_type" }, 400);
  }
  if (url.hostname === "api.dropboxapi.com" && path === "/oauth2/token/revoke") {
    // Revoking a token is also what revokes the grant: subsequent refreshes fail.
    const email = bearerEmail(init);
    const a = email ? dbx.accounts.get(email) : undefined;
    if (a) a.connected = false;
    return new Response(null, { status: 200 });
  }

  // Everything else requires a valid bearer token for a connected account.
  const email = bearerEmail(init);
  const a = email ? dbx.accounts.get(email) : undefined;
  if (!a || !a.connected) return json({ error: { ".tag": "auth" } }, 401);

  if (path === "/2/users/get_current_account")
    return json({ email: a.email, account_id: a.account_id });

  if (path === "/2/files/create_folder_v2") {
    // 409 already-exists is what the product treats as success (worker/dropbox/dropbox.ts).
    if (a.hasFolder) return json({ error: { ".tag": "path" } }, 409);
    a.hasFolder = true;
    return json({ metadata: { ".tag": "folder", name: "dearkarl", path_display: "/dearkarl", path_lower: "/dearkarl" } });
  }
  if (path === "/2/files/list_folder") {
    // path/not_found on a folder that doesn't exist yet → the product reads it as empty.
    if (!a.hasFolder) return json({ error: { ".tag": "path" } }, 409);
    const body = JSON.parse(String(init?.body ?? "{}"));
    const root = String(body.path ?? "/dearkarl");
    const entries = [...a.files.entries()]
      .filter(([p]) => p.startsWith(`${root}/`))
      .map(([p, content]) => fileMeta(p, content));
    return json({ entries, cursor: "stub-cursor" });
  }
  if (path === "/2/files/get_metadata") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const content = a.files.get(String(body.path ?? ""));
    if (content === undefined) return json({ error: { ".tag": "path" } }, 409);
    return json(fileMeta(String(body.path), content));
  }
  if (method === "GET") return json({ error: `stub: unhandled ${method} ${path}` }, 501);

  // content.dropboxapi.com
  const arg = JSON.parse(new Headers(init?.headers).get("Dropbox-API-Arg") ?? "{}");
  if (url.hostname === "content.dropboxapi.com" && path === "/2/files/upload") {
    const p = String(arg.path ?? "");
    const content = String(init?.body ?? "");
    a.files.set(p, content);
    a.hasFolder = true;
    return json(fileMeta(p, content));
  }
  if (url.hostname === "content.dropboxapi.com" && path === "/2/files/download") {
    const p = String(arg.path ?? "");
    const content = a.files.get(p);
    if (content === undefined) return json({ error: { ".tag": "path" } }, 409);
    return new Response(content, { status: 200 });
  }
  return json({ error: `stub: unhandled ${method} ${path}` }, 501);
}

function page(title: string, body: string): Response {
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:40rem;margin:32px auto;padding:0 16px}
input{font:inherit;padding:6px 8px;width:100%;box-sizing:border-box;margin:2px 0 10px}
input[type=checkbox]{width:auto}button{font:inherit;padding:8px 16px;margin-right:8px}
.stub{background:#fde68a;padding:6px 10px;display:inline-block;font-weight:600}</style>
<p class="stub">LOCAL STUB — not Dropbox, nothing leaves this machine</p>${body}`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

/** Browser pages and test controls under /api/stub/dropbox. Null when not ours. */
export async function stubDropboxPage(request: Request, url: URL): Promise<Response | null> {
  const p = url.pathname.slice("/api/stub/dropbox".length);
  const callback = url.searchParams.get("redirect_uri") ?? "/";
  const state = url.searchParams.get("state") ?? "";

  if (p === "/oauth2/authorize") {
    return page(
      "Allow DearKarl (stub)",
      `<h1>Allow DearKarl</h1><p>DearKarl wants to read and write in the <code>dearkarl</code> folder of your Dropbox app folder, and see your email address.</p>
<form method="get" action="/api/stub/dropbox/oauth2/decide">
<input type="hidden" name="redirect_uri" value="${esc(callback)}">
<input type="hidden" name="state" value="${esc(state)}">
<label>Dropbox account email<input name="email" value="ania@example.com"></label>
<button name="decision" value="allow">Allow</button><button name="decision" value="deny">Cancel</button></form>`,
    );
  }
  if (p === "/oauth2/decide") {
    const target = new URL(callback, url);
    target.searchParams.set("state", state);
    if (url.searchParams.get("decision") === "allow") {
      const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
      account(email).connected = true;
      target.searchParams.set("code", `dbxstub:${email}`);
    } else {
      target.searchParams.set("error", "access_denied");
    }
    return Response.redirect(target.href, 302);
  }
  if ((p === "/expire" || p === "/restore") && request.method === "POST") {
    const email = String((await request.formData()).get("email") ?? "").trim().toLowerCase();
    const a = dbx.accounts.get(email) ?? account(email);
    a.connected = p === "/restore";
    return json({ ok: true });
  }
  return null;
}

/** For /api/stub/state: one account's Dropbox side, files included. */
export function dropboxStateFor(email: string) {
  const a = dbx.accounts.get(email);
  if (!a) return null;
  return {
    connected: a.connected,
    folder: a.hasFolder ? "dearkarl" : null,
    files: [...a.files.entries()].map(([path, content]) => ({ path, content })),
  };
}

/** For the dashboard. */
export function dropboxDashboard(): string {
  const rows = [...dbx.accounts.entries()]
    .map(
      ([email, a]) =>
        `<h3>${esc(email)} — ${a.connected ? "connected" : "revoked"}</h3>
${a.hasFolder ? `<p>folder: <code>dearkarl</code></p>` : ""}
${[...a.files.entries()].map(([p, c]) => `<details><summary>${esc(p)}</summary><pre>${esc(c)}</pre></details>`).join("")}`,
    )
    .join("");
  return rows || "<p>Empty.</p>";
}
