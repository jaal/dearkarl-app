/**
 * Sign in with Microsoft, and save to the dearkarl folder in the user's
 * OneDrive app folder (phase 3).
 *
 *   GET  /api/microsoft/start?terms=1&notes=1&connect=1
 *        → login.microsoftonline.com authorize, with a state nonce kept in a short cookie
 *   GET  /api/microsoft/callback?code&state
 *        → back from Microsoft: exchange the code, read the account, make or
 *          sign in the user, store the Microsoft tokens, set the session
 *
 * Like Dropbox there is no install-the-App hop, so the callback is a single
 * pass: Microsoft returns the code straight back. The user's access/refresh
 * tokens are stored in the msft_* columns; the only Microsoft credential kept
 * here is the worker's own client_id/secret.
 */
import UsersDB, { BuildNotesDB, type UserTableRow } from "../db";
import type { MicrosoftAppConfig } from "../microsoft/app";
import MicrosoftToken, { hasMicrosoftWriteScope } from "../microsoft/token";
import { TERMS_VERSION } from "../../shared/legal";
import { ApiPaths } from "../../shared/api";
import { getSid, getUniqueLogin } from "./utils";
import { SESSION_MAX_AGE, sessionCookie, type NewAccount } from "./login";
import ErrorResponse, { ApiErrors } from "./errors";
import { Analytics, noAnalytics } from "../analytics";

const STATE_COOKIE = "msft_state";
const STATE_MAX_AGE = 15 * 60;

/**
 * What the user asked for before leaving for Microsoft, carried in the state
 * cookie. `created` is set by us, not the user: the account was made on the
 * way in, so the return still starts onboarding.
 */
type Intent = { terms: boolean; notes: boolean; connect: boolean; created: boolean };

const flagsOf = (i: Intent) =>
  [i.terms, i.notes, i.connect, i.created].map((b) => (b ? "1" : "0")).join("");

const stateCookie = (value: string, maxAge: number) =>
  `${STATE_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api/microsoft; Max-Age=${maxAge}`;

function readStateCookie(request: Request): { nonce: string; intent: Intent } | null {
  const m = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)msft_state=([a-f0-9]{32})\.([01]{4})/);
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
  redirect(`/app?microsoft=${encodeURIComponent(outcome)}`, cookies);

export function isMicrosoftPath(url: URL): boolean {
  return url.pathname === ApiPaths.microsoftStart || url.pathname === ApiPaths.microsoftCallback;
}

export interface MicrosoftDeps {
  cfg: MicrosoftAppConfig | null;
  db: D1Database;
  onNewAccount?: (account: NewAccount) => void;
  analytics?: Analytics;
}

export async function microsoftHandler(request: Request, deps: MicrosoftDeps): Promise<Response> {
  const url = new URL(request.url);

  // Microsoft not configured on this deployment: the app hides the button.
  if (!deps.cfg) return new ErrorResponse(ApiErrors.InvalidRequest);
  const cfg = deps.cfg;
  const client = new MicrosoftToken(cfg);
  const redirectUri = `${url.origin}${ApiPaths.microsoftCallback}`;

  if (url.pathname === ApiPaths.microsoftStart && request.method === "GET") {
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

  if (url.pathname === ApiPaths.microsoftCallback && request.method === "GET")
    return callback(request, url, client, redirectUri, deps);

  return new ErrorResponse(ApiErrors.InvalidRequest);
}

async function callback(
  request: Request,
  url: URL,
  client: MicrosoftToken,
  redirectUri: string,
  deps: MicrosoftDeps,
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
  if (!hasMicrosoftWriteScope(tokens.scope)) return toApp("no_write_scope", [clear]);

  const account = await client.getCurrentAccount(tokens.access_token);
  if (!account) return toApp("failed", [clear]);
  const email = account.email;

  try {
    const sid = getSid(request);
    const current = sid ? await usersDb.getUserBySid(sid) : null;
    // "Connect Microsoft" from the account page: only for the signed-in account,
    // and only if Microsoft vouches for the same address.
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
      deps.onNewAccount?.({ email, login: row.login!, buildNotes: saved.intent.notes, dest: "microsoft" });
      analytics.account(email, "account_created", {});
      user = row;
    } else {
      await usersDb.setSession(email, sessionId);
    }

    // Microsoft tokens go in the msft_* columns. Microsoft gives no refresh
    // expiry, so refresh_expires stays null; a revoked grant is caught on refresh.
    await usersDb.setMicrosoftStorage(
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
    console.error("microsoft callback failed:", (e as Error)?.name, (e as Error)?.message?.slice(0, 200));
    return toApp("failed", [clear]);
  }
}
