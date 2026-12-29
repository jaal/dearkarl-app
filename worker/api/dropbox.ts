/**
 * Sign in with Dropbox, and save to the dearkarl folder in the user's Dropbox
 * app folder (phase 5).
 *
 *   GET  /api/dropbox/start?terms=1&notes=1&connect=1
 *        → www.dropbox.com/oauth2/authorize, with a state nonce kept in a short cookie
 *   GET  /api/dropbox/callback?code&state
 *        → back from Dropbox: exchange the code, read the account, make or
 *          sign in the user, store the Dropbox tokens, set the session
 *
 * Unlike GitHub there is no install-the-App hop, so the callback is a single
 * pass: Dropbox returns the code straight back. The user's access/refresh
 * tokens are stored in the dbx_* columns; the only Dropbox credential kept
 * here is the worker's own client_id/secret.
 */
import UsersDB, { BuildNotesDB, type UserTableRow } from "../db";
import type { DropboxAppConfig } from "../dropbox/app";
import DropboxToken, { hasDropboxWriteScope } from "../dropbox/token";
import { TERMS_VERSION } from "../../shared/legal";
import { ApiPaths } from "../../shared/api";
import { getSid, getUniqueLogin } from "./utils";
import { SESSION_MAX_AGE, sessionCookie, type NewAccount } from "./login";
import ErrorResponse, { ApiErrors } from "./errors";
import { Analytics, noAnalytics } from "../analytics";

const STATE_COOKIE = "dbx_state";
const STATE_MAX_AGE = 15 * 60;

/**
 * What the user asked for before leaving for Dropbox, carried in the state
 * cookie. `created` is set by us, not the user: the account was made on the
 * way in, so the return still starts onboarding.
 */
type Intent = { terms: boolean; notes: boolean; connect: boolean; created: boolean };

const flagsOf = (i: Intent) =>
  [i.terms, i.notes, i.connect, i.created].map((b) => (b ? "1" : "0")).join("");

const stateCookie = (value: string, maxAge: number) =>
  `${STATE_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/dropbox; Max-Age=${maxAge}`;

function readStateCookie(request: Request): { nonce: string; intent: Intent } | null {
  const m = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)dbx_state=([a-f0-9]{32})\.([01]{4})/);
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
  redirect(`/app?dropbox=${encodeURIComponent(outcome)}`, cookies);

export function isDropboxPath(url: URL): boolean {
  return url.pathname === ApiPaths.dropboxStart || url.pathname === ApiPaths.dropboxCallback;
}

export interface DropboxDeps {
  cfg: DropboxAppConfig | null;
  db: D1Database;
  onNewAccount?: (account: NewAccount) => void;
  analytics?: Analytics;
}

export async function dropboxHandler(request: Request, deps: DropboxDeps): Promise<Response> {
  const url = new URL(request.url);

  // Dropbox not configured on this deployment: the app hides the button.
  if (!deps.cfg) return new ErrorResponse(ApiErrors.InvalidRequest);
  const cfg = deps.cfg;
  const client = new DropboxToken(cfg);
  const redirectUri = `${url.origin}${ApiPaths.dropboxCallback}`;

  if (url.pathname === ApiPaths.dropboxStart && request.method === "GET") {
    const intent: Intent = {
      terms: url.searchParams.get("terms") === "1",
      notes: url.searchParams.get("notes") === "1",
      connect: url.searchParams.get("connect") === "1",
      created: false,
    };
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return redirect(client.getLoginUrl(redirectUri, nonce), [
      stateCookie(`${nonce}.${flagsOf(intent)}`, STATE_MAX_AGE),
    ]);
  }

  if (url.pathname === ApiPaths.dropboxCallback && request.method === "GET")
    return callback(request, url, client, redirectUri, deps);

  return new ErrorResponse(ApiErrors.InvalidRequest);
}

async function callback(
  request: Request,
  url: URL,
  client: DropboxToken,
  redirectUri: string,
  deps: DropboxDeps,
): Promise<Response> {
  const analytics = deps.analytics ?? noAnalytics;
  const usersDb = new UsersDB(deps.db);
  const clear = stateCookie("", 0);
  const saved = readStateCookie(request);
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return toApp("cancelled", [clear]);
  // The nonce must come back exactly as we sent it: without this, someone
  // could sign a victim's browser into the attacker's account.
  if (!saved || !code || url.searchParams.get("state") !== saved.nonce)
    return toApp("failed", [clear]);

  const tokens = await client.getAccessToken(code, redirectUri);
  if (!tokens) return toApp("failed", [clear]);
  // A grant without the write scope is a sign-in Karl can't save anything with.
  if (!hasDropboxWriteScope(tokens.scope)) return toApp("no_write_scope", [clear]);

  const account = await client.getCurrentAccount(tokens.access_token);
  if (!account) return toApp("failed", [clear]);
  const email = account.email;

  try {
    const sid = getSid(request);
    const current = sid ? await usersDb.getUserBySid(sid) : null;
    // "Connect Dropbox" from the account page: only for the signed-in account,
    // and only if Dropbox vouches for the same address.
    if (saved.intent.connect && current?.email !== email)
      return toApp(current ? "email_mismatch" : "failed", [clear]);

    let user = await usersDb.getUser(email);
    const isNew = user === null;
    if (isNew && !saved.intent.terms) return toApp("terms", [clear]);

    const sessionId = crypto.randomUUID();
    const now = Date.now();
    if (user === null) {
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
      if (saved.intent.notes) await new BuildNotesDB(deps.db).subscribe(email, "signup", now);
      deps.onNewAccount?.({ email, login: row.login!, buildNotes: saved.intent.notes, dest: "dropbox" });
      analytics.account(email, "account_created", {});
      user = row;
    } else {
      await usersDb.setSession(email, sessionId);
    }

    // Dropbox tokens go in the dbx_* columns. Dropbox gives no refresh expiry,
    // so refresh_expires stays null; a revoked grant is caught on refresh.
    await usersDb.setDropboxStorage(
      email,
      account.account_id,
      tokens.access_token,
      Date.now() + tokens.expires_in * 1000,
      tokens.refresh_token ?? null,
      null,
    );

    const outcome = saved.intent.connect
      ? "connected"
      : isNew
        ? "new"
        : "existing";
    return toApp(outcome, [clear, sessionCookie(sessionId, SESSION_MAX_AGE)]);
  } catch (e) {
    console.error("dropbox callback failed:", (e as Error)?.name, (e as Error)?.message?.slice(0, 200));
    return toApp("failed", [clear]);
  }
}
