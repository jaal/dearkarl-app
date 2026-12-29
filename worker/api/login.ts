import { Analytics, noAnalytics } from "../analytics";
import { deleteAccountHandler, sessionHandler } from "./account";
import GoogleToken from "../google/token";
import { hasDriveScope } from "../google/scope";
import {
  RequestPayload,
  ResponsePayloadProfile,
  isRequestPayloadCode,
  isLoginRequest,
  isCodeRequest,
  isActiveRequest,
  ActiveSession,
  LoginUrl,
  isLogoutRequest,
  isAccountDeleteRequest,
  isSessionRequest,
  isTokensRequest,
  isTokensRevokeRequest,
  isAddressRequest,
  isBuildNotesRequest,
  isAnalyticsObjectionRequest,
} from "../../shared/api";
import UsersDB, { BuildNotesDB, UserTableRow } from "../db";
import { buildNotesHandler } from "./buildNotes";
import { analyticsObjectionHandler } from "./analyticsObjection";
import { TERMS_VERSION } from "../../shared/legal";
import { getPayload, getSid, getValidToken, getUniqueLogin } from "./utils";
import ErrorResponse, { ApiErrors } from "./errors";
import { tokenHandler } from "./tokens";
import { addressHandler } from "./address";
import { type GitHubAppConfig } from "../github/app";
import { type DropboxAppConfig } from "../dropbox/app";
import { type MicrosoftAppConfig } from "../microsoft/app";
import DropboxToken, { getValidDropboxToken } from "../dropbox/token";
import MicrosoftToken, { getValidMicrosoftToken } from "../microsoft/token";
import { GitHubStore, providerOf } from "../storage";

/** Session cookie lifetime when Google does not bound it: 30 days. */
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

export const sessionCookie = (sid: string, maxAge: number) =>
  `sid=${sid}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

export const CLEAR_SID_COOKIE = sessionCookie("", 0);

type AccessData = {
  access_token: string;
  expires_in: string;
  refresh_token: string;
  refresh_token_expires_in: string;
  id_token: string;
  scope?: string;
};

function convertExpireToDate(expires_in: string) {
  const expiresTmp = parseInt(expires_in);
  if (isNaN(expiresTmp)) return 0;

  return expiresTmp * 1000 + Date.now();
}

/** Who just signed up: their Google address, Karl local part, and build-notes choice. */
export type NewAccount = {
  email: string;
  login: string;
  buildNotes: boolean;
  /** Where the account saves; Google sign-up = Drive. */
  dest?: "gdrive" | "github" | "dropbox" | "microsoft";
};

export async function loginHandler(
  request: Request,
  secret: string,
  db: Env["DB"],
  /** Called once per account, after its row is stored. Must not throw. */
  onNewAccount?: (account: NewAccount) => void,
  analytics: Analytics = noAnalytics,
  /** The GitHub App, when this deployment has one (decisions/0016). */
  github: GitHubAppConfig | null = null,
  /** The Dropbox App, when this deployment has one (phase 5). */
  dropbox: DropboxAppConfig | null = null,
  /** The Microsoft App, when this deployment has one (phase 3). */
  microsoft: MicrosoftAppConfig | null = null,
) {
  // Token routes must be handled before getPayload: reading the body here would
  // consume it, and tokenHandler needs to parse the POST body itself.
  const url = new URL(request.url);
  if (isTokensRequest(url) || isTokensRevokeRequest(url)) {
    return tokenHandler(request, db);
  }
  if (isAddressRequest(url)) {
    return addressHandler(request, db, undefined, analytics);
  }
  if (isBuildNotesRequest(url)) {
    return buildNotesHandler(request, db);
  }
  if (isAnalyticsObjectionRequest(url)) {
    return analyticsObjectionHandler(request, db, analytics);
  }
  if (isSessionRequest(url)) {
    return sessionHandler(request, db, github !== null, dropbox !== null, microsoft !== null);
  }
  if (isAccountDeleteRequest(url)) {
    return deleteAccountHandler(request, db, new GoogleToken(secret), github, dropbox, microsoft);
  }

  const payload: RequestPayload | null = await getPayload(request);

  const client = new GoogleToken(secret);
  if (isLogoutRequest(url)) {
    const sid = getSid(request);
    if (!sid) return new ErrorResponse(ApiErrors.LogoutNoSid);

    const usersDb = new UsersDB(db);
    const user = await usersDb.getUserBySid(sid);
    if (!user) return new ErrorResponse(ApiErrors.LogoutNoUser);

    // Logging out ends this browser's session only. Karl's Drive access is
    // left alone, so mail keeps landing in the folder; revoking it is what
    // deleting the account does.
    await usersDb.logout(user.email);
    return new Response(JSON.stringify({ loggedOut: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": CLEAR_SID_COOKIE,
      },
    });
  }
  if (isLoginRequest(url)) {
    const payload: LoginUrl = {
      url: client.getLoginUrl(),
    };
    return new Response(JSON.stringify(payload), { status: 200 });
  }

  if (isCodeRequest(url) && isRequestPayloadCode(payload)) {
    const access = (await client.getAccessToken(
      payload.code ?? "",
    )) as AccessData | null;
    if (!access || access.id_token === undefined)
      return new ErrorResponse(ApiErrors.CodeInvalidToken);

    // Google's consent screen shows Drive as a separate checkbox, and lets
    // the user continue with it unticked. Without it Karl cannot save a
    // thing, so make no account and keep any tokens already stored.
    if (!hasDriveScope(access.scope))
      return new ErrorResponse(ApiErrors.DriveScopeMissing);

    const jwtPayload = access.id_token.split(".")[1];
    const decoded = JSON.parse(
      atob(jwtPayload.replace(/-/g, "+").replace(/_/g, "/")),
    );
    const usersDb = new UsersDB(db);
    const buildNotes = payload.buildNotes === true;

    const user = (await usersDb.getUser(decoded.email)) as any;

    // No account without the terms box (decisions 0013). The page will not
    // send the user to Google unticked; this is the check that counts.
    // Returning users accepted when they signed up, so it is not asked again.
    if (user === null && payload.acceptedTerms !== true)
      return new ErrorResponse(ApiErrors.TermsNotAccepted);

    // Existing users keep their login; new users get a unique one derived from
    // their email (re-rolled until it doesn't collide with a stored login).
    const login =
      user?.login ?? (await getUniqueLogin(decoded.email, usersDb));

    const responsePayload: ResponsePayloadProfile = {
      type: "PROFILE",
      email: decoded.email,
      login,
      isNewUser: user === null,
    };

    const userRow: UserTableRow = {
      email: decoded.email,
      login,
      access_token: access.access_token,
      access_expires: convertExpireToDate(access.expires_in),
      refresh_token: access.refresh_token,
      refresh_expires: access.refresh_token_expires_in
        ? convertExpireToDate(access.refresh_token_expires_in)
        : null,
      session_id: crypto.randomUUID(),
    };

    const now = Date.now();
    if (user === null) {
      userRow.user_id = crypto.randomUUID();
      userRow.created_at = now;
      userRow.terms_accepted_at = now;
      userRow.terms_version = TERMS_VERSION;
      try {
        await usersDb.addUser(userRow);
        if (buildNotes) await new BuildNotesDB(db).subscribe(userRow.email, "signup", now);
        onNewAccount?.({ email: userRow.email, login, buildNotes });
        analytics.account(userRow.email, "account_created", {});
        analytics.account(userRow.email, "drive_connected", { reconnect: false });
      } catch (e) {
        // A parallel sign-in for the same new account won the insert (a
        // double-submitted callback). Join it instead of failing: keep the
        // stored address, take this sign-in's tokens and session.
        const winner = await usersDb.getUser(decoded.email);
        if (!winner?.login) throw e;
        userRow.login = winner.login;
        responsePayload.login = winner.login;
        await usersDb.updateUserTokens(userRow);
      }
    } else {
      await usersDb.updateUserTokens(userRow);
      analytics.account(userRow.email, "drive_connected", { reconnect: true });
      // An account from before acceptance was stored, signing in through
      // the sign-up screen: its tick is the first one we can record.
      if (payload.acceptedTerms === true)
        await usersDb.recordTermsAcceptance(userRow.email, TERMS_VERSION, now);
      // A returning user who ticked the box on the sign-up screen asked too.
      if (buildNotes) await new BuildNotesDB(db).subscribe(userRow.email, "signup", now);
    }

    // Google gives refresh_token_expires_in in seconds, and only while the
    // OAuth app is in testing; otherwise the session lasts SESSION_MAX_AGE.
    const refreshSeconds = Number(access.refresh_token_expires_in);
    const cookieMaxAge =
      Number.isFinite(refreshSeconds) && refreshSeconds > 120
        ? Math.floor(refreshSeconds) - 60
        : SESSION_MAX_AGE;
    return new Response(JSON.stringify(responsePayload), {
      status: 200,
      headers: {
        "Set-Cookie": sessionCookie(userRow.session_id!, cookieMaxAge),
      },
    });
  }

  if (isActiveRequest(url)) {
    const sid = getSid(request);
    if (!sid) return new ErrorResponse(ApiErrors.NoSid);

    const usersDb = new UsersDB(db);
    const user = await usersDb.getUserBySid(sid);
    if (!user) return new ErrorResponse(ApiErrors.NoUser);

    // Signed in either way; driveConnected says whether Karl can still
    // save to their storage (access revoked, expired, the box unticked, the
    // App removed, no repo picked, or the repo made public).
    const storage = providerOf(user);
    let connected = false;
    if (storage === "github") {
      if (github && user.gh_installation_id && user.gh_repo_id) {
        try {
          await new GitHubStore(github, user.gh_installation_id, user.gh_repo_id).repoName();
          connected = true;
        } catch {
          connected = false;
        }
      }
    } else if (storage === "dropbox") {
      if (dropbox) {
        connected = (await getValidDropboxToken(user, new DropboxToken(dropbox), usersDb)) !== null;
      }
    } else if (storage === "microsoft") {
      if (microsoft) {
        connected = (await getValidMicrosoftToken(user, new MicrosoftToken(microsoft), usersDb)) !== null;
      }
    } else {
      connected = (await getValidToken(user, client, usersDb)) !== null;
    }

    let responsePayload: ActiveSession = {
      userEmail: user.email,
      karlEmail: user.login ?? "Invalid",
      driveConnected: connected,
      storage,
      githubRepo: user.gh_repo ?? null,
      githubAvailable: github !== null,
      dropboxAvailable: dropbox !== null,
      microsoftAvailable: microsoft !== null,
    };

    return new Response(JSON.stringify(responsePayload), {
      status: 200,
    });
  }

  return new ErrorResponse(ApiErrors.InvalidRequest);
}

export default loginHandler;
