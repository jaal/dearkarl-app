/**
 * Local stand-in for GitHub (decisions/0016), the GitHub half of dev/stub.ts:
 * the authorize and install pages the browser visits, and the API the worker
 * calls through the wrapped fetch. Same rules as the Google stub: on only with
 * GOOGLE_STUB=1 and on localhost; the product code runs unchanged.
 *
 * Pages (GITHUB_APP_WEB_BASE points here):
 *   /api/stub/github/login/oauth/authorize    "Authorize DearKarl" (email, verified)
 *   /api/stub/github/apps/<slug>/installations/new   pick account, repo, visibility
 * Controls:
 *   POST /api/stub/github/visibility {email, private}   flip the repo (e2e)
 *   POST /api/stub/github/uninstall {email}             remove the App (e2e)
 */

type Repo = { id: number; full_name: string; private: boolean };
type GhAccount = {
  verified: boolean;
  userId: number;
  installationId: number | null;
  repos: Repo[];
  files: Map<string, string>; // path in the first repo → content
};

const gh = {
  appId: "1",
  accounts: new Map<string, GhAccount>(),
  nextId: 1000,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function account(email: string): GhAccount {
  let a = gh.accounts.get(email);
  if (!a) {
    a = { verified: true, userId: gh.nextId++, installationId: null, repos: [], files: new Map() };
    gh.accounts.set(email, a);
  }
  return a;
}

const byInstallation = (id: number) =>
  [...gh.accounts.entries()].find(([, a]) => a.installationId === id) ?? null;

function bearer(init?: RequestInit): string {
  return new Headers(init?.headers).get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
}
/** User tokens carry the email; installation tokens carry the installation id. */
const userEmail = (init?: RequestInit) => {
  const m = /^stub-ghu\.(.+)$/.exec(bearer(init));
  return m ? unb64(m[1]) : null;
};
const tokenInstallation = (init?: RequestInit) => {
  const m = /^stub-ghi\.(\d+)$/.exec(bearer(init));
  return m ? Number(m[1]) : null;
};

export function setStubGitHubAppId(appId: string | undefined): void {
  if (appId) gh.appId = appId;
}

/** The API side: github.com/login/oauth/access_token and api.github.com. */
export async function fakeGitHub(url: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const path = url.pathname;

  if (url.hostname === "github.com" && path === "/login/oauth/access_token") {
    const code = String(JSON.parse(String(init?.body ?? "{}")).code ?? "");
    const m = /^ghstub:(.+)$/.exec(code);
    return m ? json({ access_token: `stub-ghu.${b64(m[1])}` }) : json({ error: "bad_verification_code" });
  }
  if (path.startsWith("/applications/") && method === "DELETE") return new Response(null, { status: 204 });

  if (path === "/user/emails" || path === "/user/installations" || path === "/user") {
    const email = userEmail(init);
    if (!email) return json({ message: "Bad credentials" }, 401);
    const a = account(email);
    if (path === "/user/emails") return json([{ email, primary: true, verified: a.verified }]);
    if (path === "/user") return json({ id: a.userId });
    return json({
      installations: a.installationId
        ? [{ id: a.installationId, app_id: Number(gh.appId), account: { id: a.userId, type: "User" } }]
        : [],
    });
  }

  const tok = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(path);
  if (tok && method === "POST") {
    const found = byInstallation(Number(tok[1]));
    if (!found) return json({ message: "Not Found" }, 404);
    const ids = (JSON.parse(String(init?.body ?? "{}")).repository_ids ?? null) as number[] | null;
    const repos = ids ? found[1].repos.filter((r) => ids.includes(r.id)) : undefined;
    if (ids && repos!.length !== ids.length) return json({ message: "repository not in installation" }, 422);
    return json({ token: `stub-ghi.${tok[1]}`, ...(repos ? { repositories: repos } : {}) }, 201);
  }
  const inst = /^\/app\/installations\/(\d+)$/.exec(path);
  if (inst && method === "DELETE") {
    const found = byInstallation(Number(inst[1]));
    if (found) found[1].installationId = null;
    return new Response(null, { status: 204 });
  }

  const id = tokenInstallation(init);
  const found = id !== null ? byInstallation(id) : null;
  if (!found) return json({ message: "Bad credentials" }, 401);
  const a = found[1];
  if (path === "/installation/repositories") return json({ repositories: a.repos });

  const c = /^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)$/.exec(path);
  if (c) {
    const repo = a.repos.find((r) => r.full_name === c[1]);
    if (!repo) return json({ message: "Not Found" }, 404);
    const file = c[2].split("/").map(decodeURIComponent).join("/");
    if (method === "PUT") {
      if (a.files.has(file)) return json({ message: "sha wasn't supplied" }, 422);
      a.files.set(file, unb64(JSON.parse(String(init?.body ?? "{}")).content ?? ""));
      return json({ content: { path: file } }, 201);
    }
    if (a.files.has(file)) return new Response(a.files.get(file)!, { status: 200 });
    const listing = [...a.files.entries()]
      .filter(([p]) => p.startsWith(`${file}/`) && !p.slice(file.length + 1).includes("/"))
      .map(([p, body]) => ({ name: p.split("/").pop(), path: p, size: body.length, type: "file" }));
    return listing.length ? json(listing) : json({ message: "Not Found" }, 404);
  }
  return json({ message: `stub: unhandled ${method} ${path}` }, 501);
}

function page(title: string, body: string): Response {
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:40rem;margin:32px auto;padding:0 16px}
input{font:inherit;padding:6px 8px;width:100%;box-sizing:border-box;margin:2px 0 10px}
input[type=checkbox]{width:auto}button{font:inherit;padding:8px 16px;margin-right:8px}
.stub{background:#fde68a;padding:6px 10px;display:inline-block;font-weight:600}</style>
<p class="stub">LOCAL STUB — not GitHub, nothing leaves this machine</p>${body}`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

/** Browser pages and test controls under /api/stub/github. Null when not ours. */
export async function stubGitHubPage(request: Request, url: URL): Promise<Response | null> {
  const p = url.pathname.slice("/api/stub/github".length);
  const callback = new URL("/api/github/callback", url);

  if (p === "/login/oauth/authorize") {
    return page(
      "Authorize DearKarl (stub)",
      `<h1>Authorize DearKarl</h1><p>DearKarl wants to read your email addresses.</p>
<form method="get" action="/api/stub/github/authorize-decide">
<input type="hidden" name="state" value="${esc(url.searchParams.get("state") ?? "")}">
<label>GitHub account email<input name="email" value="ania@example.com"></label>
<label><input type="checkbox" name="verified" value="1" checked> Email is verified</label><br>
<button name="decision" value="allow">Authorize</button><button name="decision" value="deny">Cancel</button></form>`,
    );
  }
  if (p === "/authorize-decide") {
    const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
    callback.searchParams.set("state", url.searchParams.get("state") ?? "");
    if (url.searchParams.get("decision") !== "allow") callback.searchParams.set("error", "access_denied");
    else {
      account(email).verified = url.searchParams.get("verified") === "1";
      callback.searchParams.set("code", `ghstub:${email}`);
    }
    return Response.redirect(callback.href, 302);
  }
  if (/^\/apps\/[^/]+\/installations\/new$/.test(p)) {
    return page(
      "Install DearKarl (stub)",
      `<h1>Install DearKarl</h1><p>Repository access: <b>Only select repositories</b>. Permissions: contents (read and write).</p>
<form method="get" action="/api/stub/github/install-decide">
<input type="hidden" name="state" value="${esc(url.searchParams.get("state") ?? "")}">
<label>Install on account (email)<input name="email" value="ania@example.com"></label>
<label>Repositories (comma-separated)<input name="repos" value="ania/notes"></label>
<label><input type="checkbox" name="private" value="1" checked> Private</label><br>
<button>Install &amp; Authorize</button></form>`,
    );
  }
  if (p === "/install-decide") {
    const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
    const a = account(email);
    a.installationId ??= gh.nextId++;
    const isPrivate = url.searchParams.get("private") === "1";
    a.repos = (url.searchParams.get("repos") ?? "")
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean)
      .map((full_name, i) => ({ id: a.installationId! * 10 + i, full_name, private: isPrivate }));
    callback.searchParams.set("state", url.searchParams.get("state") ?? "");
    callback.searchParams.set("code", `ghstub:${email}`);
    callback.searchParams.set("installation_id", String(a.installationId));
    callback.searchParams.set("setup_action", "install");
    return Response.redirect(callback.href, 302);
  }
  if ((p === "/visibility" || p === "/uninstall") && request.method === "POST") {
    const form = await request.formData();
    const a = account(String(form.get("email") ?? "").trim().toLowerCase());
    if (p === "/uninstall") a.installationId = null;
    else for (const r of a.repos) r.private = form.get("private") === "1";
    return json({ ok: true });
  }
  return null;
}

/** For /api/stub/state: one account's GitHub side, files included. */
export function gitHubStateFor(email: string) {
  const a = gh.accounts.get(email);
  if (!a) return null;
  return {
    installed: a.installationId !== null,
    repos: a.repos,
    files: [...a.files.entries()].map(([path, content]) => ({ path, content })),
  };
}

/** For the dashboard. */
export function gitHubDashboard(): string {
  const rows = [...gh.accounts.entries()]
    .map(
      ([email, a]) =>
        `<h3>${esc(email)} — ${a.installationId ? `installation ${a.installationId}` : "not installed"}</h3>
<p>${a.repos.map((r) => `${esc(r.full_name)} (${r.private ? "private" : "public"})`).join(", ") || "no repos"}</p>
${[...a.files.entries()].map(([p, c]) => `<details><summary>${esc(p)}</summary><pre>${esc(c)}</pre></details>`).join("")}`,
    )
    .join("");
  return rows || "<p>Empty.</p>";
}
