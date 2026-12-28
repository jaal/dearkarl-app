import type { MicrosoftAppConfig } from "./app";
import type { UserTableRow } from "../db";
import type UsersDB from "../db";

const AUTHORITY = "https://login.microsoftonline.com";
const GRAPH = "https://graph.microsoft.com/v1.0";

/**
 * The one scope set Karl needs (phase 2): the app folder Microsoft gives this
 * app, so it can only ever touch the folder it creates (NN 2.1), plus
 * `offline_access` for the refresh token and the openid/email claims that let
 * us read the account's address for the Karl allowlist.
 */
export const MICROSOFT_SCOPES =
  "offline_access openid profile email Files.ReadWrite.AppFolder User.Read";

/** A Microsoft grant must include the app-folder write scope, or Karl can't save anything. */
export function hasMicrosoftWriteScope(scope: string | undefined): boolean {
  return (scope ?? "").split(/\s+/).includes("Files.ReadWrite.AppFolder");
}

interface TokenInfo {
  access_token: string;
  token_type: string;
  expires_in: number; // seconds
  refresh_token?: string;
  scope?: string;
}

export class MicrosoftToken {
  #cfg: MicrosoftAppConfig;
  constructor(cfg: MicrosoftAppConfig) {
    this.#cfg = cfg;
  }

  get #tokenUrl() {
    return `${AUTHORITY}/common/oauth2/v2.0/token`;
  }

  /**
   * The browser's first hop. `redirectUri` is the worker's own
   * /api/microsoft/callback, computed per request (the origin differs on
   * localhost). `state` is the nonce the worker keeps in the state cookie;
   * Microsoft echoes it back, so the callback can prove this round trip
   * started here.
   */
  getLoginUrl(redirectUri: string, state: string) {
    const url = new URL(`${this.#cfg.webBase}/common/oauth2/v2.0/authorize`);
    url.searchParams.set("client_id", this.#cfg.clientId);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("response_mode", "query");
    // Without "offline_access" Microsoft issues no refresh token, and access
    // tokens last only ~1h — the account would have to reconnect constantly.
    url.searchParams.set("scope", MICROSOFT_SCOPES);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    return url.href;
  }

  /**
   * Trade the authorization code for tokens. Returns null on any failure so
   * callers never see Microsoft's raw error body.
   */
  async getAccessToken(code: string, redirectUri: string): Promise<TokenInfo | null> {
    const body = new URLSearchParams({
      code,
      grant_type: "authorization_code",
      client_id: this.#cfg.clientId,
      client_secret: this.#cfg.clientSecret,
      redirect_uri: redirectUri,
      scope: MICROSOFT_SCOPES,
    });
    try {
      const response = await fetch(this.#tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      if (!response.ok) return null;
      const data = (await response.json().catch(() => ({}))) as TokenInfo & { error?: string };
      return data.access_token ? data : null;
    } catch {
      return null;
    }
  }

  /**
   * Renew an access token from a refresh token. Throws so the caller can tell
   * a revoked/lapsed grant (which Microsoft answers with an error) apart.
   */
  async refreshAccessToken(refreshToken: string): Promise<TokenInfo> {
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      grant_type: "refresh_token",
      client_id: this.#cfg.clientId,
      client_secret: this.#cfg.clientSecret,
      scope: MICROSOFT_SCOPES,
    });
    const response = await fetch(this.#tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = (await response.json().catch(() => ({}))) as TokenInfo & { error?: string };
    if (!response.ok)
      throw new Error(`Microsoft token refresh failed: ${data.error ?? response.status}`);
    if (!data.access_token)
      throw new Error("Microsoft token refresh returned no access token");
    return data;
  }

  /**
   * Best-effort revoke, used when the account is deleted. The v2.0 revoke
   * endpoint takes the refresh token it issued.
   */
  async revoke(token: string): Promise<void> {
    const response = await fetch(`${AUTHORITY}/common/oauth2/v2.0/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.#cfg.clientId,
        client_secret: this.#cfg.clientSecret,
        token,
      }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(`Microsoft token revoke failed: ${data.error ?? response.status}`);
    }
  }

  /**
   * Who the token belongs to: the account's email (the Karl allowlist) and id.
   * `preferred_username` covers consumer + work/school accounts where `mail`
   * may be absent.
   */
  async getCurrentAccount(
    accessToken: string,
  ): Promise<{ email: string; account_id: string } | null> {
    const res = await fetch(`${GRAPH}/me?$select=id,mail,userPrincipalName`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      mail?: string;
      userPrincipalName?: string;
    };
    const email = (data.mail ?? data.userPrincipalName ?? "").toLowerCase();
    if (!data.id || !email) return null;
    return { email, account_id: data.id };
  }

  /** Local expiry check only. Microsoft has no tokeninfo endpoint; a token
      revoked server-side is caught on refresh (or on the first 401). */
  isTokenValid(expires: number): boolean {
    return expires - 60 * 1000 > Date.now();
  }
}

/**
 * The Microsoft analogue of `getValidToken` (worker/api/utils.ts). Returns a
 * usable access token, refreshing from the stored refresh token when needed,
 * or null when the account can't be reached (no token, or the grant is gone).
 *
 * A null here means the user must connect again; the email handler turns it
 * into a "sign in again" / "connect again" mail via `isStoreAuthError`.
 */
export async function getValidMicrosoftToken(
  user: UserTableRow,
  client: MicrosoftToken,
  db: UsersDB,
): Promise<string | null> {
  if (user.msft_access_token && client.isTokenValid(user.msft_access_expires ?? 0))
    return user.msft_access_token;
  if (!user.msft_refresh_token) return null;
  try {
    const refreshed = await client.refreshAccessToken(user.msft_refresh_token);
    // A refresh keeps whatever was granted: a grant without the write scope
    // still can't save.
    if (!hasMicrosoftWriteScope(refreshed.scope)) return null;
    await db.updateMicrosoftTokens(
      user.email,
      refreshed.access_token,
      Date.now() + refreshed.expires_in * 1000,
    );
    return refreshed.access_token;
  } catch (e) {
    console.warn(
      "microsoft token refresh failed:",
      String((e as Error)?.message ?? e).slice(0, 120),
    );
    return null;
  }
}

export default MicrosoftToken;
