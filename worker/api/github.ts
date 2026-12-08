/**
 * Sign in with GitHub, and connect one private repo (decisions/0016).
 *
 *   GET  /api/github/start?terms=1&notes=1&connect=1
 *        → github.com authorize, with a state nonce kept in a short cookie
 *   GET  /api/github/callback?code&state[&installation_id]
 *        → back from GitHub: after sign-in, or after installing the App
 *          (the App asks for user authorization during installation, so both
 *          land here with a code)
 *   GET  /api/github/repos   private repos the installation was given
 *   POST /api/github/repo    {repoId}: write to this one
 *   POST /api/storage/drive  go back to Google Drive
 *
 * The user token from the code is used for a few reads (emails, user id,
 * installations) and then revoked; it is never stored.
 */
import UsersDB, { BuildNotesDB, type UserTableRow } from "../db";
import {
  type GitHubAppConfig,
  authorizeUrl,
  exchangeCode,
  installUrl,
  installationRepos,
  primaryVerifiedEmail,
  revokeUserToken,
  ownInstallationIds,
} from "../github/app";
import { TERMS_VERSION } from "../../shared/legal";
import { ApiPaths, type GitHubRepoChoice } from "../../shared/api";
import { getSid, getUniqueLogin, getValidToken } from "./utils";
import { SESSION_MAX_AGE, sessionCookie, type NewAccount } from "./login";
import ErrorResponse, { ApiErrors } from "./errors";
import type GoogleToken from "../google/token";
import { Analytics, noAnalytics } from "../analytics";

const STATE_COOKIE = "gh_state";
const STATE_MAX_AGE = 15 * 60;

/**
 * What the user asked for before leaving for GitHub, carried in the state
 * cookie. `created` is set by us, not the user: the account was made on the
 * way to the install page, so the return from it still starts onboarding.
 */
type Intent = { terms: boolean; notes: boolean; connect: boolean; created: boolean };

const flagsOf = (i: Intent) =>
  [i.terms, i.notes, i.connect, i.created].map((b) => (b ? "1" : "0")).join("");

const stateCookie = (value: string, maxAge: number) =>
  `${STATE_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/github; Max-Age=${maxAge}`;

function readStateCookie(request: Request): { nonce: string; intent: Intent } | null {
  const m = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)gh_state=([a-f0-9]{32})\.([01]{4})/);
  if (!m) return null;
  const [t, n, c, created] = m[2].split("").map((x) => x === "1");
  return { nonce: m[1], intent: { terms: t, notes: n, connect: c, created } };
}

function redirect(to: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: to, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

/** Back to the app with a reason the page turns into words (src/App.tsx). */
const toApp = (outcome: string, cookies: string[] = []) =>
  redirect(`/app?github=${encodeURIComponent(outcome)}`, cookies);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export function isGitHubPath(url: URL): boolean {
  return url.pathname.startsWith("/api/github/") || url.pathname === ApiPaths.storageDrive;
}

export interface GitHubDeps {
  cfg: GitHubAppConfig | null;
  db: D1Database;
  google: GoogleToken;
  onNewAccount?: (account: NewAccount) => void;
  analytics?: Analytics;
}

export async function gitHubHandler(request: Request, deps: GitHubDeps): Promise<Response> {
  const url = new URL(request.url);
  const usersDb = new UsersDB(deps.db);

  if (url.pathname === ApiPaths.storageDrive && request.method === "POST")
    return switchToDrive(request, usersDb, deps.google);

  // GitHub not configured on this deployment: the app hides the button.
  if (!deps.cfg) return new ErrorResponse(ApiErrors.InvalidRequest);
  const cfg = deps.cfg;
  const redirectUri = `${url.origin}${ApiPaths.githubCallback}`;

  if (url.pathname === ApiPaths.githubStart && request.method === "GET") {
    const intent: Intent = {
      terms: url.searchParams.get("terms") === "1",
      notes: url.searchParams.get("notes") === "1",
      connect: url.searchParams.get("connect") === "1",
      created: false,
    };
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return redirect(authorizeUrl(cfg, redirectUri, nonce), [
      stateCookie(`${nonce}.${flagsOf(intent)}`, STATE_MAX_AGE),
    ]);
  }

  if (url.pathname === ApiPaths.githubCallback && request.method === "GET")
    return callback(request, url, cfg, redirectUri, usersDb, deps);

  // Everything below is for a signed-in account.
  const sid = getSid(request);
  const user = sid ? await usersDb.getUserBySid(sid) : null;
  if (!user) return new ErrorResponse(ApiErrors.NoUser);

  if (url.pathname === ApiPaths.githubRepos && request.method === "GET") {
    if (!user.gh_installation_id) return json({ repos: [] });
    const repos = await installationRepos(cfg, user.gh_installation_id);
    return json({ repos: repos.filter((r) => r.private).map(({ id, full_name }) => ({ id, full_name })) });
  }

  if (url.pathname === ApiPaths.githubRepo && request.method === "POST") {
    const body = (await request.json().catch(() => null)) as GitHubRepoChoice | null;
    if (!user.gh_installation_id || typeof body?.repoId !== "number")
      return new ErrorResponse(ApiErrors.InvalidRequest);
    const repo = (await installationRepos(cfg, user.gh_installation_id)).find((r) => r.id === body.repoId);
    // Only a repo GitHub says this installation covers, and only a private one.
    if (!repo || !repo.private) return new ErrorResponse(ApiErrors.InvalidRequest);
    await usersDb.setGitHubStorage(user.email, user.gh_installation_id, repo);
    return json({ repo: repo.full_name });
  }

  return new ErrorResponse(ApiErrors.InvalidRequest);
}

async function callback(
  request: Request,
  url: URL,
  cfg: GitHubAppConfig,
  redirectUri: string,
  usersDb: UsersDB,
  deps: GitHubDeps,
): Promise<Response> {
  const analytics = deps.analytics ?? noAnalytics;
  const clear = stateCookie("", 0);
  const saved = readStateCookie(request);
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return toApp("cancelled", [clear]);
  // The nonce must come back exactly as we sent it: without this, someone
  // could sign a victim's browser into the attacker's account.
  if (!saved || !code || url.searchParams.get("state") !== saved.nonce) return toApp("failed", [clear]);

  let userToken: string;
  try {
    userToken = await exchangeCode(cfg, code, redirectUri);
  } catch {
    return toApp("failed", [clear]);
  }

  try {
    const email = await primaryVerifiedEmail(userToken);
    if (!email) return toApp("no_verified_email", [clear]);

    // "Connect GitHub" from the account page: only for the account signed in
    // in this browser, and only if GitHub vouches for the same address.
    const sid = getSid(request);
    const current = sid ? await usersDb.getUserBySid(sid) : null;
    if (saved.intent.connect && current?.email !== email)
      return toApp(current ? "email_mismatch" : "failed", [clear]);

    let user = await usersDb.getUser(email);
    const isNew = user === null;
    if (isNew && !saved.intent.terms) return toApp("terms", [clear]);

    const sessionId = crypto.randomUUID();
    if (user === null) {
      const now = Date.now();
      const row: UserTableRow = {
        email,
        login: await getUniqueLogin(email, usersDb),
        session_id: sessionId,
        user_id: crypto.randomUUID(),
        created_at: now,
        terms_accepted_at: now,
        terms_version: TERMS_VERSION,
      };
      await usersDb.addUser(row);
      // A GitHub sign-up saves to GitHub, even before the App is installed.
      await usersDb.setGitHubStorage(email, null, null);
      row.storage = "github";
      if (saved.intent.notes) await new BuildNotesDB(deps.db).subscribe(email, "signup", now);
      deps.onNewAccount?.({ email, login: row.login!, buildNotes: saved.intent.notes, dest: "github" });
      analytics.account(email, "account_created", {});
      user = row;
    } else {
      await usersDb.setSession(email, sessionId);
    }

    // Which installation? Only one on this GitHub user's own account: an id
    // in the URL alone proves nothing, anyone can type one, and an installation
    // the user merely reaches as a collaborator belongs to someone else.
    const reachable = await ownInstallationIds(cfg, userToken);
    const fromUrl = Number(url.searchParams.get("installation_id"));
    const installationId = reachable.includes(fromUrl)
      ? fromUrl
      : user.gh_installation_id && reachable.includes(user.gh_installation_id)
        ? user.gh_installation_id
        : reachable.length === 1
          ? reachable[0]
          : null;

    // A returning Google account signing in with GitHub just signs in; its
    // mail keeps going to Drive unless it asked to connect GitHub.
    const wantsGitHub = isNew || saved.intent.connect || user.storage === "github";
    const session = sessionCookie(sessionId, SESSION_MAX_AGE);
    if (!wantsGitHub)
      // From the sign-up screen (terms ticked): say it was an existing account.
      return saved.intent.terms ? toApp("existing", [clear, session]) : redirect("/app", [clear, session]);

    // Made in this round trip, or on the way to the install page.
    const created = isNew || saved.intent.created;
    if (installationId === null) {
      // Not installed yet (or installed on several accounts and none chosen):
      // install, and come back here with a fresh code and the same state.
      const next = { ...saved.intent, created };
      return redirect(installUrl(cfg, saved.nonce), [
        session,
        stateCookie(`${saved.nonce}.${flagsOf(next)}`, STATE_MAX_AGE),
      ]);
    }

    const repos = await installationRepos(cfg, installationId);
    const privateRepos = repos.filter((r) => r.private);
    const keep = privateRepos.find((r) => r.id === user!.gh_repo_id);
    const pick = keep ?? (privateRepos.length === 1 ? privateRepos[0] : null);
    await usersDb.setGitHubStorage(email, installationId, pick);
    // No GitHub event yet: the server event list is fixed by decisions/0014.

    const outcome =
      pick !== null
        ? "connected"
        : privateRepos.length > 1
          ? "pick_repo"
          : "no_private_repo";
    return toApp(created ? `${outcome}_new` : outcome, [clear, session]);
  } finally {
    await revokeUserToken(cfg, userToken);
  }
}

/** Back to Drive: only when Karl can actually reach the user's Drive. */
async function switchToDrive(request: Request, usersDb: UsersDB, google: GoogleToken): Promise<Response> {
  const sid = getSid(request);
  const user = sid ? await usersDb.getUserBySid(sid) : null;
  if (!user) return new ErrorResponse(ApiErrors.NoUser);
  const token = await getValidToken(user, google, usersDb);
  if (!token) return json({ switched: false, needsGoogle: true });
  await usersDb.setDriveStorage(user.email);
  return json({ switched: true });
}
