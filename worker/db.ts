import { HASH_LENGTH } from "../shared/address";
export interface UserTableRow {
  email: string;
  login?: string;
  access_token?: string | null;
  access_expires?: number | null;
  refresh_token?: string | null;
  refresh_expires?: number | null;
  session_id?: string | null;
  /** Random id (decisions 0015); never derived from the email. */
  user_id?: string | null;
  created_at?: number | null;
  terms_accepted_at?: number | null;
  terms_version?: string | null;
  /** decisions/0016: 'gdrive' (default), 'github' or 'dropbox'. */
  storage?: string | null;
  gh_installation_id?: number | null;
  gh_repo_id?: number | null;
  gh_repo?: string | null;
  /** phase 2, Dropbox (see worker/dropbox/*): the account id and the user's
      own tokens. Kept in dedicated columns, not the Google ones. */
  dbx_account_id?: string | null;
  dbx_access_token?: string | null;
  dbx_access_expires?: number | null;
  dbx_refresh_token?: string | null;
  dbx_refresh_expires?: number | null;
  /** phase 3, Microsoft (see worker/microsoft/*): the account id and the user's
      own tokens. Kept in dedicated columns, not the Google ones. */
  msft_account_id?: string | null;
  msft_access_token?: string | null;
  msft_access_expires?: number | null;
  msft_refresh_token?: string | null;
  msft_refresh_expires?: number | null;
  /** GDPR art. 21 objection to the service events; NULL = none. */
  analytics_objected_at?: number | null;
}

class UsersDB {
  constructor(private readonly db: D1Database) {}

  /**
   * Fetch a user by email. Returns null if not found.
   */
  async getUser(email: string): Promise<UserTableRow | null> {
    const row = await this.db
      .prepare(`SELECT * FROM users WHERE email = ?`)
      .bind(email)
      .first<UserTableRow>();

    if (!row) return null;

    return row;
  }

  async removeUser(email: string): Promise<UserTableRow | null> {
    const row = await this.db
      .prepare(`DELETE FROM users WHERE email = ?`)
      .bind(email)
      .first<UserTableRow>();

    if (!row) return null;

    return row;
  }

  /**
   * Deletes the user and every API token they made, in one transaction.
   * The Drive folder is the user's and is not touched.
   */
  async deleteAccount(email: string): Promise<void> {
    await this.db.batch([
      // Traces are kept two years (privacy §10); expire the old ones here, so
      // no scheduled job is needed.
      this.db.prepare(`DELETE FROM deleted_accounts WHERE deleted_on < date('now', '-2 years')`),
      // The trace (decisions 0015): id and days only, no address.
      this.db
        .prepare(
          `INSERT OR IGNORE INTO deleted_accounts (user_id, created_on, deleted_on)
           SELECT user_id, date(created_at / 1000, 'unixepoch'), date('now')
           FROM users WHERE email = ? AND user_id IS NOT NULL`,
        )
        .bind(email),
      this.db.prepare(`DELETE FROM api_tokens WHERE email = ?`).bind(email),
      this.db.prepare(`DELETE FROM login_codes WHERE email = ?`).bind(email),
      this.db.prepare(`DELETE FROM build_notes WHERE email = ?`).bind(email),
      this.db.prepare(`DELETE FROM users WHERE email = ?`).bind(email),
    ]);
  }

  /**
   * Returns true when a login is already taken by any user.
   */
  async loginExists(login: string): Promise<boolean> {
    const row = await this.db
      .prepare(`SELECT 1 AS found FROM users WHERE login = ?`)
      .bind(login)
      .first();
    return row !== null;
  }

  /**
   * Fetch a user by session. Returns null if not found.
   */
  /**
   * True when another user already has an address with this prefix and name
   * (whatever their hash). `exceptEmail` leaves the asking user out.
   */
  async addressNameTaken(
    prefixAndName: string,
    exceptEmail: string | null = null,
  ): Promise<boolean> {
    const row = await this.db
      .prepare(
        `SELECT 1 AS found FROM users
         WHERE substr(login, 1, length(login) - ?) = ?
           AND (? IS NULL OR email <> ?)
         LIMIT 1`,
      )
      .bind(HASH_LENGTH + 1, prefixAndName, exceptEmail, exceptEmail)
      .first();
    return row !== null;
  }

  /** Changes a user's address local part. Throws if another user holds it. */
  async updateLogin(email: string, login: string): Promise<void> {
    await this.db
      .prepare(`UPDATE users SET login = ? WHERE email = ?`)
      .bind(login, email)
      .run();
  }

  /**
   * True when this account has objected to the service events (GDPR art. 21,
   * migration 0008). An address with no account has not objected.
   */
  async isAnalyticsObjected(email: string): Promise<boolean> {
    const row = await this.db
      .prepare(
        `SELECT 1 AS found FROM users
         WHERE email = ? COLLATE NOCASE AND analytics_objected_at IS NOT NULL`,
      )
      .bind(email)
      .first();
    return row !== null;
  }

  /** Records or clears the objection. Keeps the first time if already set. */
  async setAnalyticsObjected(email: string, objected: boolean, now: number): Promise<void> {
    const stmt = objected
      ? this.db
          .prepare(
            `UPDATE users SET analytics_objected_at = COALESCE(analytics_objected_at, ?) WHERE email = ?`,
          )
          .bind(now, email)
      : this.db.prepare(`UPDATE users SET analytics_objected_at = NULL WHERE email = ?`).bind(email);
    await stmt.run();
  }

  async getUserBySid(sid: string): Promise<UserTableRow | null> {
    const row = await this.db
      .prepare(`SELECT * FROM users WHERE session_id = ?`)
      .bind(sid)
      .first<UserTableRow>();

    if (!row) return null;

    return row;
  }

  /**
   * Insert a new user. Throws if the email or login already exists
   * (UNIQUE constraint violation).
   */
  async addUser(user: UserTableRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO users (email, login, access_token, access_expires, refresh_token, refresh_expires, session_id,
                            user_id, created_at, terms_accepted_at, terms_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        user.email,
        user.login ?? null,
        user.access_token ?? null,
        user.access_expires ?? null,
        user.refresh_token ?? null,
        user.refresh_expires ?? null,
        user.session_id ?? null,
        user.user_id ?? null,
        user.created_at ?? null,
        user.terms_accepted_at ?? null,
        user.terms_version ?? null,
      )
      .run();
  }

  /**
   * Point the account at a GitHub installation. `repo` is null while the
   * installation covers several repos and the user has not picked one yet;
   * `installationId` is null while the App is not installed yet.
   */
  async setGitHubStorage(
    email: string,
    installationId: number | null,
    repo: { id: number; full_name: string } | null,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET storage = 'github', gh_installation_id = ?, gh_repo_id = ?, gh_repo = ?
         WHERE email = ?`,
      )
      .bind(installationId, repo?.id ?? null, repo?.full_name ?? null, email)
      .run();
  }

  /** Back to Drive. The GitHub fields go with it: no record of a repo we no longer write to. */
  async setDriveStorage(email: string): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET storage = 'gdrive', gh_installation_id = NULL, gh_repo_id = NULL, gh_repo = NULL
         WHERE email = ?`,
      )
      .bind(email)
      .run();
  }

  /**
   * Point the account at Dropbox (phase 2, see worker/dropbox/*). The GitHub
   * fields go with it, so one account has one destination (decisions/0016).
   * The user's Dropbox tokens are stored here, in the dbx_* columns; a
   * Dropbox account has no Google refresh_token.
   */
  async setDropboxStorage(
    email: string,
    accountId: string | null,
    accessToken: string | null,
    accessExpires: number | null,
    refreshToken: string | null,
    refreshExpires: number | null,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET storage = 'dropbox',
             gh_installation_id = NULL, gh_repo_id = NULL, gh_repo = NULL,
             dbx_account_id = ?,
             dbx_access_token = ?,
             dbx_access_expires = ?,
             dbx_refresh_token = ?,
             dbx_refresh_expires = ?
         WHERE email = ?`,
      )
      .bind(
        accountId,
        accessToken,
        accessExpires,
        refreshToken,
        refreshExpires,
        email,
      )
      .run();
  }

  /**
   * Refresh a Dropbox access token in place. Only the access token and its
   * expiry move; the refresh token and the account id are untouched, and a
   * Dropbox account has no Google refresh_token.
   */
  async updateDropboxTokens(
    email: string,
    accessToken: string,
    accessExpires: number,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET dbx_access_token = ?, dbx_access_expires = ?
         WHERE email = ?`,
      )
      .bind(accessToken, accessExpires, email)
      .run();
  }

  /** Dropbox is gone: clear its columns, e.g. when switching back to Drive. */
  async clearDropboxStorage(email: string): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET dbx_account_id = NULL,
             dbx_access_token = NULL,
             dbx_access_expires = NULL,
             dbx_refresh_token = NULL,
             dbx_refresh_expires = NULL
         WHERE email = ?`,
      )
      .bind(email)
      .run();
  }

  /**
   * Point the account at Microsoft OneDrive (phase 3, see worker/microsoft/*).
   * The GitHub and Dropbox fields go with it, so one account has one
   * destination (decisions/0016). The user's Microsoft tokens are stored here,
   * in the msft_* columns; a Microsoft account has no Google refresh_token.
   */
  async setMicrosoftStorage(
    email: string,
    accountId: string | null,
    accessToken: string | null,
    accessExpires: number | null,
    refreshToken: string | null,
    refreshExpires: number | null,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET storage = 'microsoft',
             gh_installation_id = NULL, gh_repo_id = NULL, gh_repo = NULL,
             dbx_account_id = NULL, dbx_access_token = NULL,
             dbx_access_expires = NULL, dbx_refresh_token = NULL,
             dbx_refresh_expires = NULL,
             msft_account_id = ?,
             msft_access_token = ?,
             msft_access_expires = ?,
             msft_refresh_token = ?,
             msft_refresh_expires = ?
         WHERE email = ?`,
      )
      .bind(
        accountId,
        accessToken,
        accessExpires,
        refreshToken,
        refreshExpires,
        email,
      )
      .run();
  }

  /**
   * Refresh a Microsoft access token in place. Only the access token and its
   * expiry move; the refresh token and the account id are untouched, and a
   * Microsoft account has no Google refresh_token.
   */
  async updateMicrosoftTokens(
    email: string,
    accessToken: string,
    accessExpires: number,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET msft_access_token = ?, msft_access_expires = ?
         WHERE email = ?`,
      )
      .bind(accessToken, accessExpires, email)
      .run();
  }

  /** Microsoft is gone: clear its columns, e.g. when switching back to Drive. */
  async clearMicrosoftStorage(email: string): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET msft_account_id = NULL,
             msft_access_token = NULL,
             msft_access_expires = NULL,
             msft_refresh_token = NULL,
             msft_refresh_expires = NULL
         WHERE email = ?`,
      )
      .bind(email)
      .run();
  }

  /**
   * Record that an account accepted the terms, for accounts made before
   * acceptance was stored. Keeps an earlier acceptance as it is.
   */
  async recordTermsAcceptance(email: string, version: string, now: number): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users SET terms_accepted_at = ?, terms_version = ?
         WHERE email = ? AND terms_accepted_at IS NULL`,
      )
      .bind(now, version, email)
      .run();
  }

  /**
   * Update tokens for an existing user. If refreshToken is omitted/null,
   * the existing refresh_token / refresh_expires are left untouched.
   */
  async updateUserTokens(user: UserTableRow): Promise<void> {
    await this.db
      .prepare(
        `UPDATE users
         SET access_token = ?,
             access_expires = ?,
             refresh_token = COALESCE(?, refresh_token),
             refresh_expires = COALESCE(?, refresh_expires),
             session_id = COALESCE(?, session_id)
         WHERE email = ?`,
      )
      .bind(
        user.access_token ?? null,
        user.access_expires ?? null,
        user.refresh_token ?? null,
        user.refresh_expires ?? null,
        user.session_id ?? null,
        user.email,
      )
      .run();
  }

  /** Ends the browser session only. Karl keeps its Drive access, so mail
      keeps being saved while the user is logged out. */
  async logout(email: string): Promise<void> {
    await this.db
      .prepare(`UPDATE users SET session_id = null WHERE email = ?`)
      .bind(email)
      .run();
  }

  async setSession(email: string, sessionId: string): Promise<void> {
    await this.db
      .prepare(`UPDATE users SET session_id = ? WHERE email = ?`)
      .bind(sessionId, email)
      .run();
  }
}

export interface ApiTokenRow {
  id: number;
  email: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  created_at: number;
  expires_at: number | null;
  last_used_at: number | null;
  revoked_at: number | null;
}

/** Result of a PAT lookup: the owning user plus the matching token id. */
export type TokenUser = { user: UserTableRow; tokenId: number };

/**
 * Access to the `api_tokens` table — Personal Access Tokens used to
 * authenticate MCP clients. Only SHA-256 hashes of tokens are persisted.
 */
/** Where consent came from: the sign-up box or the account page. */
export type BuildNotesSource = "signup" | "account";

/** The build-notes list (decisions 0011): a row means "yes, mail me". */
export class BuildNotesDB {
  constructor(private db: D1Database) {}

  async isSubscribed(email: string): Promise<boolean> {
    const row = await this.db
      .prepare(`SELECT 1 AS found FROM build_notes WHERE email = ?`)
      .bind(email)
      .first();
    return row !== null;
  }

  /** Keeps the first consent's time and source if the row already exists. */
  async subscribe(email: string, source: BuildNotesSource, now: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO build_notes (email, consented_at, source) VALUES (?, ?, ?)
         ON CONFLICT(email) DO NOTHING`,
      )
      .bind(email, now, source)
      .run();
  }

  async unsubscribe(email: string): Promise<void> {
    await this.db.prepare(`DELETE FROM build_notes WHERE email = ?`).bind(email).run();
  }
}

class ApiTokensDB {
  constructor(private readonly db: D1Database) {}

  async createToken(row: {
    email: string;
    name: string;
    tokenHash: string;
    tokenPrefix: string;
    createdAt: number;
    expiresAt: number | null;
  }): Promise<number> {
    const result = await this.db
      .prepare(
        `INSERT INTO api_tokens
           (email, name, token_hash, token_prefix, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        row.email,
        row.name,
        row.tokenHash,
        row.tokenPrefix,
        row.createdAt,
        row.expiresAt,
      )
      .run();
    return Number(result.meta.last_row_id);
  }

  /**
   * Resolve a token hash to its owning user in one query. Returns null for an
   * unknown, revoked, or expired token.
   */
  async findUserByTokenHash(
    tokenHash: string,
    now: number,
  ): Promise<TokenUser | null> {
    const row = await this.db
      .prepare(
        `SELECT
           u.email AS u_email,
           u.login AS u_login,
           u.access_token AS u_access_token,
           u.access_expires AS u_access_expires,
           u.refresh_token AS u_refresh_token,
           u.refresh_expires AS u_refresh_expires,
           u.session_id AS u_session_id,
           t.id AS token_id
         FROM api_tokens t
         JOIN users u ON u.email = t.email
         WHERE t.token_hash = ?
           AND t.revoked_at IS NULL
           AND (t.expires_at IS NULL OR t.expires_at > ?)`,
      )
      .bind(tokenHash, now)
      .first<Record<string, unknown>>();

    if (!row) return null;

    return {
      user: {
        email: row.u_email as string,
        login: (row.u_login as string) ?? undefined,
        access_token: (row.u_access_token as string) ?? null,
        access_expires: (row.u_access_expires as number) ?? null,
        refresh_token: (row.u_refresh_token as string) ?? null,
        refresh_expires: (row.u_refresh_expires as number) ?? null,
        session_id: (row.u_session_id as string) ?? null,
      },
      tokenId: Number(row.token_id),
    };
  }

  async listActiveTokens(email: string, now: number): Promise<ApiTokenRow[]> {
    const rows = await this.db
      .prepare(
        `SELECT * FROM api_tokens
         WHERE email = ?
           AND revoked_at IS NULL
           AND (expires_at IS NULL OR expires_at > ?)
         ORDER BY created_at DESC`,
      )
      .bind(email, now)
      .all<ApiTokenRow>();
    return rows.results ?? [];
  }

  async revokeToken(email: string, id: number): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE api_tokens
         SET revoked_at = ?
         WHERE id = ? AND email = ?`,
      )
      .bind(Date.now(), id, email)
      .run();
    return (result.meta.changes ?? 0) > 0;
  }

  async touchToken(tokenId: number, now: number): Promise<void> {
    await this.db
      .prepare(`UPDATE api_tokens SET last_used_at = ? WHERE id = ?`)
      .bind(now, tokenId)
      .run();
  }
}

/** One "I don't know this address" mail per sender address per this window. */
export const UNKNOWN_SENDER_NOTICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Claim the right to send the unknown-sender mail to `address`. Returns true
 * (and records the send) if none went out in the last 24 h. A single UPSERT,
 * so two mails arriving at once cannot both win.
 */
/** How long a stranger's address is kept after Karl last answered it. */
export const UNKNOWN_SENDER_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function claimUnknownSenderNotice(
  db: D1Database,
  address: string,
  now: number,
): Promise<boolean> {
  // The privacy policy promises these rows live at most 30 days.
  await db
    .prepare(`DELETE FROM unknown_sender_notices WHERE last_sent < ?`)
    .bind(now - UNKNOWN_SENDER_RETENTION_MS)
    .run();
  const row = await db
    .prepare(
      `INSERT INTO unknown_sender_notices (address, last_sent)
       VALUES (?, ?)
       ON CONFLICT(address) DO UPDATE SET last_sent = excluded.last_sent
       WHERE unknown_sender_notices.last_sent <= ?
       RETURNING address`,
    )
    .bind(address.toLowerCase(), now, now - UNKNOWN_SENDER_NOTICE_WINDOW_MS)
    .first();
  return row !== null;
}

export default UsersDB;
export { ApiTokensDB };
