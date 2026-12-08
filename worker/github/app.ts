/**
 * The DearKarl GitHub App (decisions/0016). Created with
 * `node scripts/github-app.mjs create`; owned by jaal for now.
 *
 * Two kinds of credential, and only one is ever stored:
 *  - the App's private key (a Worker secret) signs a short JWT, which buys an
 *    installation token scoped to the one repo the user picked, valid one hour,
 *    minted per request and never stored;
 *  - a user token from "Sign in with GitHub", used once to read the verified
 *    email and the user's installations, then revoked. Never stored.
 */

export const GITHUB_API = "https://api.github.com";

export interface GitHubAppConfig {
  appId: string;
  clientId: string;
  clientSecret: string;
  /** PKCS#8 PEM ("BEGIN PRIVATE KEY"). GitHub hands out PKCS#1; convert once. */
  privateKey: string;
  /** github.com/apps/<slug>, for the install link. */
  slug: string;
  /** Where the browser goes for GitHub's own pages. Only the local stub changes it. */
  webBase: string;
}

type GitHubEnv = {
  GITHUB_APP_ID?: string;
  GITHUB_APP_CLIENT_ID?: string;
  GITHUB_APP_CLIENT_SECRET?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_APP_SLUG?: string;
  GITHUB_APP_WEB_BASE?: string;
};

/** Null until every secret is set: GitHub stays hidden instead of half-working. */
export function readGitHubApp(env: unknown): GitHubAppConfig | null {
  const e = env as GitHubEnv;
  if (
    !e.GITHUB_APP_ID ||
    !e.GITHUB_APP_CLIENT_ID ||
    !e.GITHUB_APP_CLIENT_SECRET ||
    !e.GITHUB_APP_PRIVATE_KEY ||
    !e.GITHUB_APP_SLUG
  )
    return null;
  return {
    appId: e.GITHUB_APP_ID,
    clientId: e.GITHUB_APP_CLIENT_ID,
    clientSecret: e.GITHUB_APP_CLIENT_SECRET,
    privateKey: e.GITHUB_APP_PRIVATE_KEY,
    slug: e.GITHUB_APP_SLUG,
    webBase: e.GITHUB_APP_WEB_BASE || "https://github.com",
  };
}

/** GitHub refused the credential, or the installation is gone: reconnect. */
export class GitHubAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitHubAuthError";
  }
}

export function ghHeaders(token: string, accept = "application/vnd.github+json") {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    "User-Agent": "dearkarl",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

/** GitHub's status and error message only: never a token, never mail content. */
export async function ghError(res: Response, context: string): Promise<Error> {
  let detail = "";
  try {
    detail = String(((await res.json()) as { message?: string }).message ?? "").slice(0, 120);
  } catch {
    // not JSON
  }
  const message = `${context}: ${res.status} ${detail}`.trim();
  return res.status === 401 || res.status === 403 || res.status === 404
    ? new GitHubAuthError(message)
    : new Error(message);
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlJson = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)));

async function importKey(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, "")
    .replace(/\\n/g, "");
  if (pem.includes("BEGIN RSA PRIVATE KEY"))
    throw new Error("GITHUB_APP_PRIVATE_KEY is PKCS#1; convert it with openssl pkcs8 -topk8 -nocrypt");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/** The App's own JWT: ten minutes is GitHub's maximum; back-dated for clock skew. */
export async function appJwt(cfg: GitHubAppConfig, now = Date.now()): Promise<string> {
  const iat = Math.floor(now / 1000) - 60;
  const signingInput = `${b64urlJson({ alg: "RS256", typ: "JWT" })}.${b64urlJson({
    iat,
    exp: iat + 540,
    iss: cfg.appId,
  })}`;
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    await importKey(cfg.privateKey),
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${b64url(new Uint8Array(sig))}`;
}

export interface RepoInfo {
  id: number;
  full_name: string;
  private: boolean;
}

/**
 * An installation token for exactly one repo, contents read/write, plus what
 * GitHub says about that repo — including whether it is private.
 */
export async function installationToken(
  cfg: GitHubAppConfig,
  installationId: number,
  repoId: number,
): Promise<{ token: string; repo: RepoInfo }> {
  const res = await fetch(`${GITHUB_API}/app/installations/${installationId}/access_tokens`, {
    method: "POST",
    headers: { ...ghHeaders(await appJwt(cfg)), "Content-Type": "application/json" },
    body: JSON.stringify({ repository_ids: [repoId], permissions: { contents: "write" } }),
  });
  // 422: the repo is no longer in the installation. Same remedy as a removed
  // installation: connect again.
  if (res.status === 422) throw new GitHubAuthError("repository no longer in the installation");
  if (!res.ok) throw await ghError(res, "installation token");
  const data = (await res.json()) as { token: string; repositories?: RepoInfo[] };
  const repo = data.repositories?.find((r) => r.id === repoId);
  if (!repo) throw new GitHubAuthError("installation token did not cover the repository");
  return { token: data.token, repo };
}

/** Every repo the installation was given, for the user to pick one. */
export async function installationRepos(
  cfg: GitHubAppConfig,
  installationId: number,
): Promise<RepoInfo[]> {
  const tokRes = await fetch(`${GITHUB_API}/app/installations/${installationId}/access_tokens`, {
    method: "POST",
    headers: { ...ghHeaders(await appJwt(cfg)), "Content-Type": "application/json" },
    body: JSON.stringify({ permissions: { metadata: "read" } }),
  });
  if (!tokRes.ok) throw await ghError(tokRes, "installation token");
  const { token } = (await tokRes.json()) as { token: string };
  const res = await fetch(`${GITHUB_API}/installation/repositories?per_page=100`, {
    headers: ghHeaders(token),
  });
  if (!res.ok) throw await ghError(res, "installation repositories");
  const data = (await res.json()) as { repositories?: RepoInfo[] };
  return (data.repositories ?? []).map((r) => ({ id: r.id, full_name: r.full_name, private: r.private }));
}

/** Removes the App from the user's account: the GitHub side of deleting an account. */
export async function deleteInstallation(cfg: GitHubAppConfig, installationId: number): Promise<void> {
  const res = await fetch(`${GITHUB_API}/app/installations/${installationId}`, {
    method: "DELETE",
    headers: ghHeaders(await appJwt(cfg)),
  });
  if (!res.ok && res.status !== 404) throw await ghError(res, "delete installation");
}

// ------------------------------------------------------------ user sign-in

export function authorizeUrl(cfg: GitHubAppConfig, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: redirectUri, state });
  return `${cfg.webBase}/login/oauth/authorize?${q}`;
}

export function installUrl(cfg: GitHubAppConfig, state: string): string {
  return `${cfg.webBase}/apps/${encodeURIComponent(cfg.slug)}/installations/new?state=${encodeURIComponent(state)}`;
}

export async function exchangeCode(cfg: GitHubAppConfig, code: string, redirectUri: string): Promise<string> {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "dearkarl" },
    body: JSON.stringify({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!res.ok || !data.access_token) throw new GitHubAuthError(`code exchange: ${data.error ?? res.status}`);
  return data.access_token;
}

/** The primary address, only if GitHub has verified it (decisions/0016 §1). */
export async function primaryVerifiedEmail(userToken: string): Promise<string | null> {
  const res = await fetch(`${GITHUB_API}/user/emails`, { headers: ghHeaders(userToken) });
  if (!res.ok) throw await ghError(res, "user emails");
  const emails = (await res.json()) as Array<{ email: string; primary: boolean; verified: boolean }>;
  const primary = emails.find((e) => e.primary && e.verified);
  return primary ? primary.email.trim().toLowerCase() : null;
}

/**
 * Installations of our App on this user's own GitHub account: the check on a
 * returned installation_id, and the only ones we ever save to.
 *
 * `GET /user/installations` alone is not enough: it lists every installation
 * the user can reach, and a collaborator on one repo of someone else's account
 * reaches that account's installation. Our installation token then lists all
 * of that account's repos, not just the ones the collaborator may see. So keep
 * only installations whose account is the signed-in user.
 */
export async function ownInstallationIds(cfg: GitHubAppConfig, userToken: string): Promise<number[]> {
  const me = await fetch(`${GITHUB_API}/user`, { headers: ghHeaders(userToken) });
  if (!me.ok) throw await ghError(me, "user");
  const { id: userId } = (await me.json()) as { id: number };
  const res = await fetch(`${GITHUB_API}/user/installations?per_page=100`, { headers: ghHeaders(userToken) });
  if (!res.ok) throw await ghError(res, "user installations");
  const data = (await res.json()) as {
    installations?: Array<{ id: number; app_id: number; account?: { id: number; type: string } | null }>;
  };
  return (data.installations ?? [])
    .filter(
      (i) =>
        String(i.app_id) === cfg.appId &&
        i.account?.type === "User" &&
        typeof userId === "number" &&
        i.account.id === userId,
    )
    .map((i) => i.id);
}

/** Best effort: the user token has done its job and is not kept. */
export async function revokeUserToken(cfg: GitHubAppConfig, userToken: string): Promise<void> {
  await fetch(`${GITHUB_API}/applications/${cfg.clientId}/token`, {
    method: "DELETE",
    headers: {
      Authorization: `Basic ${btoa(`${cfg.clientId}:${cfg.clientSecret}`)}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "dearkarl",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ access_token: userToken }),
  }).catch(() => undefined);
}
