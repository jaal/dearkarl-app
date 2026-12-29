/**
 * The DearKarl Dropbox app (phase 1), mirroring the GitHub App config in
 * worker/github/app.ts.
 *
 * Like GitHub, the app is only "present" when every secret is set; otherwise
 * `readDropboxApp` returns null and the UI hides the Dropbox option rather
 * than half-working. The secrets are Worker secrets (`wrangler secret put
 * DROPBOX_CLIENT_ID` / `DROPBOX_CLIENT_SECRET`), never in wrangler.json.
 *
 * Two kinds of credential, and only one is ever stored:
 *  - the app's client_id/client_secret, used to exchange the authorization
 *    code, to refresh and to revoke — these are the worker's own;
 *  - the user's access/refresh tokens, which carry the user's identity and
 *    are the only thing kept in the users table (dbx_* columns).
 */

export interface DropboxAppConfig {
  clientId: string;
  clientSecret: string;
  /** Where the browser goes for Dropbox's own pages. Only the local stub changes it. */
  webBase: string;
}

type DropboxEnv = {
  DROPBOX_CLIENT_ID?: string;
  DROPBOX_CLIENT_SECRET?: string;
  DROPBOX_WEB_BASE?: string;
};

/** Null until both secrets are set: Dropbox stays hidden instead of half-working. */
export function readDropboxApp(env: unknown): DropboxAppConfig | null {
  const e = env as DropboxEnv;
  if (!e.DROPBOX_CLIENT_ID || !e.DROPBOX_CLIENT_SECRET) return null;
  return {
    clientId: e.DROPBOX_CLIENT_ID,
    clientSecret: e.DROPBOX_CLIENT_SECRET,
    webBase: e.DROPBOX_WEB_BASE || "https://www.dropbox.com",
  };
}

/** Dropbox refused the credential, or the token is stale: reconnect. */
export class DropboxAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DropboxAuthError";
  }
}
