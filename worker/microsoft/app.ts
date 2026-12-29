/**
 * The DearKarl Microsoft (OneDrive) app (phase 2), mirroring the Dropbox app
 * config in worker/dropbox/app.ts.
 *
 * Like Dropbox, the app is only "present" when every secret is set; otherwise
 * `readMicrosoftApp` returns null and the UI hides the Microsoft option rather
 * than half-working. The secrets are Worker secrets (`wrangler secret put
 * MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET`), never in wrangler.json.
 *
 * Two kinds of credential, and only one is ever stored:
 *  - the app's client_id/client_secret, used to exchange the authorization
 *    code, to refresh and to revoke — these are the worker's own;
 *  - the user's access/refresh tokens, which carry the user's identity and
 *    are the only thing kept in the users table (msft_* columns).
 */

export interface MicrosoftAppConfig {
  clientId: string;
  clientSecret: string;
  /** Where the browser goes for Microsoft's own pages. Only the local stub changes it. */
  webBase: string;
}

type MicrosoftEnv = {
  MICROSOFT_CLIENT_ID?: string;
  MICROSOFT_CLIENT_SECRET?: string;
  MICROSOFT_WEB_BASE?: string;
};

/** Null until both secrets are set: Microsoft stays hidden instead of half-working. */
export function readMicrosoftApp(env: unknown): MicrosoftAppConfig | null {
  const e = env as MicrosoftEnv;
  if (!e.MICROSOFT_CLIENT_ID || !e.MICROSOFT_CLIENT_SECRET) return null;
  return {
    clientId: e.MICROSOFT_CLIENT_ID,
    clientSecret: e.MICROSOFT_CLIENT_SECRET,
    webBase: e.MICROSOFT_WEB_BASE || "https://login.microsoftonline.com",
  };
}

/** Microsoft refused the credential, or the token is stale: reconnect. */
export class MicrosoftAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MicrosoftAuthError";
  }
}
