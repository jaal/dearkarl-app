import type { SessionStatus } from "../../shared/api";
import UsersDB from "../db";
import ErrorResponse, { ApiErrors } from "./errors";
import { getSid } from "./utils";
import { type GitHubAppConfig, deleteInstallation } from "../github/app";
import { type DropboxAppConfig } from "../dropbox/app";
import { type MicrosoftAppConfig } from "../microsoft/app";
import DropboxToken from "../dropbox/token";
import MicrosoftToken from "../microsoft/token";

interface TokenRevoker {
  revokeGoogleToken(token: string): Promise<void>;
}

/**
 * `POST /api/account/delete`: deletes the signed-in user's account. Karl's
 * Google access is revoked, the user row and their API tokens are removed,
 * and the address stops working at once (mail to it gets the "unknown
 * sender" reply). The dearkarl folder in the user's Drive stays theirs.
 */
export async function deleteAccountHandler(
  request: Request,
  db: Env["DB"],
  google: TokenRevoker,
  github: GitHubAppConfig | null = null,
  dropbox: DropboxAppConfig | null = null,
  microsoft: MicrosoftAppConfig | null = null,
): Promise<Response> {
  if (request.method !== "POST")
    return new ErrorResponse(ApiErrors.InvalidRequest);

  const sid = getSid(request);
  if (!sid) return new ErrorResponse(ApiErrors.NoSid);

  const usersDb = new UsersDB(db);
  const user = await usersDb.getUserBySid(sid);
  if (!user) return new ErrorResponse(ApiErrors.NoUser);

  // Best effort: a token Google already dropped must not block deletion.
  if (user.refresh_token) {
    try {
      await google.revokeGoogleToken(user.refresh_token);
    } catch {
      // Already revoked or expired; nothing left to revoke.
    }
  }

  // decisions/0016: the GitHub side of revoking. The repo stays the user's.
  if (github && user.gh_installation_id) {
    try {
      await deleteInstallation(github, user.gh_installation_id);
    } catch {
      // Already removed on GitHub; nothing left to revoke.
    }
  }

  // phase 5: the Dropbox side. The user's Dropbox app folder stays theirs;
  // we just drop our access to it.
  if (dropbox && user.dbx_refresh_token) {
    try {
      await new DropboxToken(dropbox).revoke(user.dbx_refresh_token);
    } catch {
      // Already revoked or lapsed; nothing left to revoke.
    }
  }

  // phase 3: the Microsoft side. The user's OneDrive app folder stays theirs;
  // we just drop our access to it.
  if (microsoft && user.msft_refresh_token) {
    try {
      await new MicrosoftToken(microsoft).revoke(user.msft_refresh_token);
    } catch {
      // Already revoked or lapsed; nothing left to revoke.
    }
  }

  await usersDb.deleteAccount(user.email);

  return new Response(JSON.stringify({ deleted: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": "sid=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
    },
  });
}

/**
 * `GET /api/session`: `{ signedIn }` for the marketing pages' "My account"
 * link. Always 200, so a signed-out visitor causes no error in the console.
 */
export async function sessionHandler(
  request: Request,
  db: Env["DB"],
  githubAvailable = false,
  dropboxAvailable = false,
  microsoftAvailable = false,
): Promise<Response> {
  const sid = getSid(request);
  const user = sid ? await new UsersDB(db).getUserBySid(sid) : null;
  const body: SessionStatus =
    githubAvailable || dropboxAvailable || microsoftAvailable
      ? { signedIn: user !== null, githubAvailable, dropboxAvailable, microsoftAvailable }
      : { signedIn: user !== null };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
