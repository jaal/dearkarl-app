/**
 * Local stand-in for Microsoft (phase 6), the Microsoft half of dev/stub.ts:
 * the authorize page the browser visits, and the API the worker calls through
 * the wrapped fetch. Same rules as the Google, GitHub and Dropbox stubs: on
 * only with GOOGLE_STUB=1 on localhost; the product code runs unchanged.
 *
 * Pages (MICROSOFT_WEB_BASE points here):
 *   /api/stub/microsoft/common/oauth2/v2.0/authorize   "Allow DearKarl" (email)
 * Controls:
 *   POST /api/stub/microsoft/expire  {email}   revoke the grant (e2e)
 *   POST /api/stub/microsoft/restore {email}   give it back (e2e)
 */

type MsftAccount = {
  email: string;
  account_id: string;
  /** False once the grant is revoked: every call fails, refresh included. */
  connected: boolean;
  /** dearkarl folder created? */
  hasFolder: boolean;
  /** drive path (`/dearkarl/...`) → content. */
  files: Map<string, string>;
};

/** The same scope set the worker asks for (worker/microsoft/token.ts). */
const SCOPE = "offline_access openid profile email Files.ReadWrite.AppFolder User.Read";

const msft = {
  accounts: new Map<string, MsftAccount>(),
  nextId: 1000,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
const rand = () => crypto.randomUUID().split("-")[0];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function account(email: string): MsftAccount {
  let a = msft.accounts.get(email);
  if (!a) {
    a = {
      email,
      account_id: `stub-msft-${msft.nextId++}`,
      connected: true,
      hasFolder: false,
      files: new Map(),
    };
    msft.accounts.set(email, a);
  }
  return a;
}

/** Tokens carry the account email, so no token table is needed. */
const accessToken = (email: string) => `stub-msftat.${b64(email)}.${rand()}`;
const refreshToken = (email: string) => `stub-msftrt.${b64(email)}`;
function emailOf(token: string | null | undefined): string | null {
  const m = /^stub-msft(?:at|rt)\.([^.]+)/.exec(token ?? "");
  return m ? unb64(m[1]) : null;
}
function bearerEmail(init?: RequestInit): string | null {
  const h = new Headers(init?.headers);
  return emailOf(h.get("Authorization")?.replace(/^Bearer\s+/i, ""));
}

function tokenResponse(a: MsftAccount, withRefresh: boolean) {
  return json({
    access_token: accessToken(a.email),
    token_type: "Bearer",
    expires_in: 3600,
    ...(withRefresh ? { refresh_token: refreshToken(a.email) } : {}),
    scope: SCOPE,
  });
}

const fileMeta = (p: string, content: string) => {
  const name = p.split("/").pop() ?? p;
  return {
    /** The id meta()/read() are called with (onedrive.ts uses child id as the name). */
    id: name,
    name,
    size: new TextEncoder().encode(content).length,
    lastModifiedDateTime: new Date().toISOString(),
    file: {},
  };
};

/** The API side: login.microsoftonline.com and graph.microsoft.com. */
export async function fakeMicrosoft(url: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();

  // Token endpoints need no bearer; they carry the code / refresh token.
  if (url.hostname === "login.microsoftonline.com" && url.pathname === "/common/oauth2/v2.0/token") {
    const form = new URLSearchParams(String(init?.body ?? ""));
    if (form.get("grant_type") === "authorization_code") {
      const m = /^msftstub:(.+)$/.exec(form.get("code") ?? "");
      if (!m) return json({ error: "invalid_grant" }, 400);
      const who = m[1].trim().toLowerCase();
      const a = account(who);
      a.connected = true; // a fresh consent renews access
      return tokenResponse(a, true);
    }
    if (form.get("grant_type") === "refresh_token") {
      const email = emailOf(form.get("refresh_token"));
      const a = email ? msft.accounts.get(email) : undefined;
      if (!a || !a.connected) return json({ error: "invalid_grant" }, 400);
      return tokenResponse(a, false);
    }
    return json({ error: "unsupported_grant_type" }, 400);
  }
  if (url.hostname === "login.microsoftonline.com" && url.pathname === "/common/oauth2/v2.0/revoke") {
    // Revoking a token is also what revokes the grant: subsequent refreshes fail.
    const form = new URLSearchParams(String(init?.body ?? ""));
    const email = emailOf(form.get("token"));
    const a = email ? msft.accounts.get(email) : undefined;
    if (a) a.connected = false;
    return new Response(null, { status: 200 });
  }

  // Everything else requires a valid bearer token for a connected account.
  const email = bearerEmail(init);
  const a = email ? msft.accounts.get(email) : undefined;
  if (!a || !a.connected) return json({ error: { code: "InvalidAuthenticationToken" } }, 401);

  if (url.hostname === "graph.microsoft.com" && url.pathname === "/v1.0/me") {
    const q = url.searchParams.get("$select") ?? "";
    const body: Record<string, string> = { id: a.account_id };
    if (q.includes("mail")) body.mail = a.email;
    if (q.includes("userPrincipalName")) body.userPrincipalName = a.email;
    return json(body);
  }

  if (url.hostname === "graph.microsoft.com") {
    const p = url.pathname;
    // POST ${APPEROOT}/children → create the `dearkarl` folder (onedrive.ts #rootFolderId).
    if (p === "/v1.0/me/drive/special/approot/children" && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}"));
      // 409 already-exists is what the product treats as success (worker/microsoft/onedrive.ts).
      if (a.hasFolder) return json({ error: { code: "nameAlreadyExists" } }, 409);
      a.hasFolder = true;
      return json({ id: `stub-folder-${a.account_id}`, name: body.name ?? "dearkarl" });
    }
    // GET ${APPEROOT}:/dearkarl → the folder by path (onedrive.ts #folderByPath).
    const byPath = /^\/v1\.0\/me\/drive\/special\/approot:\/dearkarl$/.exec(p);
    if (byPath && method === "GET") {
      if (!a.hasFolder) return json({ error: { code: "itemNotFound" } }, 404);
      return json({ id: `stub-folder-${a.account_id}`, name: "dearkarl" });
    }
    // GET ${APPEROOT}:/dearkarl:/children (onedrive.ts #children).
    if (p === "/v1.0/me/drive/special/approot:/dearkarl:/children" && method === "GET") {
      const value = a.hasFolder
        ? [...a.files.entries()].map(([path, content]) => fileMeta(path, content))
        : [];
      return json({ value });
    }
    // PUT ${APPEROOT}:/dearkarl/<name>.md: → save (onedrive.ts save via #url:
    // a single `:` separates approot from the path, and a trailing `:` ends it).
    const save = /^\/v1\.0\/me\/drive\/special\/approot:\/dearkarl\/([^:]+):$/.exec(p);
    if (save && method === "PUT") {
      const name = decodeURIComponent(save[1]);
      const content = String(init?.body ?? "");
      a.files.set(`/dearkarl/${name}`, content);
      // A save into a missing parent folder would 404 in real Graph; the store
      // creates the folder first, but make hasFolder true so the state reads clean.
      a.hasFolder = true;
      return json(fileMeta(`/dearkarl/${name}`, content));
    }
    // GET ${APPEROOT}:/dearkarl:/<id> → meta (onedrive.ts meta; no trailing `:`).
    const meta = /^\/v1\.0\/me\/drive\/special\/approot:\/dearkarl:\/([^/:]+)$/.exec(p);
    if (meta && method === "GET") {
      const name = decodeURIComponent(meta[1]);
      const content = a.files.get(`/dearkarl/${name}`);
      if (content === undefined) return json({ error: { code: "itemNotFound" } }, 404);
      return json(fileMeta(`/dearkarl/${name}`, content));
    }
    // GET ${APPEROOT}:/dearkarl:/<id>:/content → read (onedrive.ts read). The
    // `<id>` is the child's id, which the stub sets to the file basename.
    const read = /^\/v1\.0\/me\/drive\/special\/approot:\/dearkarl:\/([^/:]+):\/content$/.exec(p);
    if (read && method === "GET") {
      const name = decodeURIComponent(read[1]);
      const body = a.files.get(`/dearkarl/${name}`);
      if (body === undefined) return json({ error: { code: "itemNotFound" } }, 404);
      return new Response(body, { status: 200 });
    }
  }
  return json({ error: `stub: unhandled ${method} ${url.pathname}` }, 501);
}

function page(title: string, body: string): Response {
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:40rem;margin:32px auto;padding:0 16px}
input{font:inherit;padding:6px 8px;width:100%;box-sizing:border-box;margin:2px 0 10px}
input[type=checkbox]{width:auto}button{font:inherit;padding:8px 16px;margin-right:8px}
.stub{background:#fde68a;padding:6px 10px;display:inline-block;font-weight:600}</style>
<p class="stub">LOCAL STUB — not Microsoft, nothing leaves this machine</p>${body}`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

/** Browser pages and test controls under /api/stub/microsoft. Null when not ours. */
export async function stubMicrosoftPage(request: Request, url: URL): Promise<Response | null> {
  const p = url.pathname.slice("/api/stub/microsoft".length);
  const callback = url.searchParams.get("redirect_uri") ?? "/";
  const state = url.searchParams.get("state") ?? "";

  if (p === "/common/oauth2/v2.0/authorize") {
    return page(
      "Allow DearKarl (stub)",
      `<h1>Allow DearKarl</h1><p>DearKarl wants to read and write in the <code>dearkarl</code> folder of your OneDrive app folder, and see your email address.</p>
<form method="get" action="/api/stub/microsoft/common/oauth2/v2.0/decide">
<input type="hidden" name="redirect_uri" value="${esc(callback)}">
<input type="hidden" name="state" value="${esc(state)}">
<label>Microsoft account email<input name="email" value="ania@example.com"></label>
<button name="decision" value="allow">Allow</button><button name="decision" value="deny">Cancel</button></form>`,
    );
  }
  if (p === "/common/oauth2/v2.0/decide") {
    const target = new URL(callback, url);
    target.searchParams.set("state", state);
    if (url.searchParams.get("decision") === "allow") {
      const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
      account(email).connected = true;
      target.searchParams.set("code", `msftstub:${email}`);
    } else {
      target.searchParams.set("error", "access_denied");
    }
    return Response.redirect(target.href, 302);
  }
  if ((p === "/expire" || p === "/restore") && request.method === "POST") {
    const email = String((await request.formData()).get("email") ?? "").trim().toLowerCase();
    const a = msft.accounts.get(email) ?? account(email);
    a.connected = p === "/restore";
    return json({ ok: true });
  }
  return null;
}

/** For /api/stub/state: one account's Microsoft side, files included. */
export function microsoftStateFor(email: string) {
  const a = msft.accounts.get(email);
  if (!a) return null;
  return {
    connected: a.connected,
    folder: a.hasFolder ? "dearkarl" : null,
    files: [...a.files.entries()].map(([path, content]) => ({ path, content })),
  };
}

/** For the dashboard. */
export function microsoftDashboard(): string {
  const rows = [...msft.accounts.entries()]
    .map(
      ([email, a]) =>
        `<h3>${esc(email)} — ${a.connected ? "connected" : "revoked"}</h3>
${a.hasFolder ? `<p>folder: <code>dearkarl</code></p>` : ""}
${[...a.files.entries()].map(([p, c]) => `<details><summary>${esc(p)}</summary><pre>${esc(c)}</pre></details>`).join("")}`,
    )
    .join("");
  return rows || "<p>Empty.</p>";
}
