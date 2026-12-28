/**
 * API contract shared between the frontend (`src`) and the worker (`worker`).
 * Wire types, runtime guards, and route constants live here so both sides
 * agree on the same shapes. Never redefine these in `src` or `worker`.
 */

const api = (path: string) => `/api/${path}`;

/** MCP (Model Context Protocol) endpoint, served from the worker itself. */
export const MCP_PATH = "/mcp";

export const ApiPaths = {
  login: api("login"),
  code: api("code"),
  logout: api("logout"),
  active: api("active"),
  tokens: api("tokens"),
  tokensRevoke: api("tokens/revoke"),
  address: api("address"),
  accountDelete: api("account/delete"),
  driveFolder: api("drive/folder"),
  session: api("session"),
  loginEmail: api("login/email"),
  loginVerify: api("login/verify"),
  loginPassword: api("login/password"),
  buildNotes: api("build-notes"),
  analyticsObjection: api("analytics-objection"),
  githubStart: api("github/start"),
  githubCallback: api("github/callback"),
  githubRepos: api("github/repos"),
  githubRepo: api("github/repo"),
  storageDrive: api("storage/drive"),
  dropboxStart: api("dropbox/start"),
  dropboxCallback: api("dropbox/callback"),
  microsoftStart: api("microsoft/start"),
  microsoftCallback: api("microsoft/callback"),
} as const;

/** `POST /api/github/repo`: save to this repo (decisions/0016). */
export interface GitHubRepoChoice {
  repoId: number;
}

/** `GET /api/github/repos`: the private repos the user can pick from. */
export interface GitHubRepos {
  repos: Array<{ id: number; full_name: string }>;
}

/** `GET /api/build-notes` answers, and `POST` takes, `{ subscribed }`. */
export interface BuildNotesState {
  subscribed: boolean;
}

export function isBuildNotesState(value: unknown): value is BuildNotesState {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as BuildNotesState).subscribed === "boolean"
  );
}

export function isBuildNotesRequest(url: URL) {
  return url.pathname === ApiPaths.buildNotes;
}

/**
 * `GET /api/analytics-objection` answers, and `POST` takes, `{ objected }`:
 * the account page's switch for the service events (GDPR art. 21).
 */
export interface AnalyticsObjectionState {
  objected: boolean;
}

export function isAnalyticsObjectionState(value: unknown): value is AnalyticsObjectionState {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as AnalyticsObjectionState).objected === "boolean"
  );
}

export function isAnalyticsObjectionRequest(url: URL) {
  return url.pathname === ApiPaths.analyticsObjection;
}

/** `POST /api/login/email`: mail a sign-in code to this address. */
export interface LoginCodeRequest {
  email: string;
}

/** `POST /api/login/verify`: trade the mailed code for a session. */
export interface LoginCodeVerify {
  email: string;
  code: string;
}

export interface LoginCodeVerified {
  loggedIn: true;
}

export function isLoginCodeRequest(value: unknown): value is LoginCodeRequest {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as LoginCodeRequest).email === "string"
  );
}

export function isLoginCodeVerify(value: unknown): value is LoginCodeVerify {
  return (
    isLoginCodeRequest(value) && typeof (value as LoginCodeVerify).code === "string"
  );
}

/** `POST /api/login/password`: the app reviewer's login (reviewerLogin.ts). */
export interface PasswordLogin {
  email: string;
  password: string;
}

/** `GET /api/login/password`: whether this deployment offers it right now. */
export interface PasswordLoginAvailability {
  available: boolean;
}

export function isPasswordLogin(value: unknown): value is PasswordLogin {
  return (
    isLoginCodeRequest(value) &&
    typeof (value as PasswordLogin).password === "string" &&
    (value as PasswordLogin).password.length <= 256
  );
}

export function isLoginRequest(url: URL) {
  return url.pathname === ApiPaths.login;
}

export function isLogoutRequest(url: URL) {
  return url.pathname === ApiPaths.logout;
}

export function isCodeRequest(url: URL) {
  return url.pathname === ApiPaths.code;
}

export function isActiveRequest(url: URL) {
  return url.pathname === ApiPaths.active;
}

export function isTokensRequest(url: URL) {
  return url.pathname === ApiPaths.tokens;
}

export function isTokensRevokeRequest(url: URL) {
  return url.pathname === ApiPaths.tokensRevoke;
}

export function isAddressRequest(url: URL) {
  return url.pathname === ApiPaths.address;
}

export function isAccountDeleteRequest(url: URL) {
  return url.pathname === ApiPaths.accountDelete;
}

export function isSessionRequest(url: URL) {
  return url.pathname === ApiPaths.session;
}

/** Response of `GET /api/session`: is this browser signed in? Cheap: it only
    looks the session cookie up, it never calls Google (unlike /api/active). */
export interface SessionStatus {
  signedIn: boolean;
  /** True when this deployment offers GitHub (decisions/0016). */
  githubAvailable?: boolean;
  /** True when this deployment offers Dropbox (phase 5). */
  dropboxAvailable?: boolean;
  /** True when this deployment offers Microsoft (phase 3). */
  microsoftAvailable?: boolean;
}

/** Where `/api/github/start` sends the user, with what they ticked. */
export function gitHubStartUrl(v: { terms?: boolean; notes?: boolean; connect?: boolean }): string {
  const q = new URLSearchParams();
  if (v.terms) q.set("terms", "1");
  if (v.notes) q.set("notes", "1");
  if (v.connect) q.set("connect", "1");
  const s = q.toString();
  return s ? `${ApiPaths.githubStart}?${s}` : ApiPaths.githubStart;
}

/** Where `/api/dropbox/start` sends the user, with what they ticked. */
export function dropboxStartUrl(v: { terms?: boolean; notes?: boolean; connect?: boolean }): string {
  const q = new URLSearchParams();
  if (v.terms) q.set("terms", "1");
  if (v.notes) q.set("notes", "1");
  if (v.connect) q.set("connect", "1");
  const s = q.toString();
  return s ? `${ApiPaths.dropboxStart}?${s}` : ApiPaths.dropboxStart;
}

/** Where `/api/microsoft/start` sends the user, with what they ticked. */
export function microsoftStartUrl(v: { terms?: boolean; notes?: boolean; connect?: boolean }): string {
  const q = new URLSearchParams();
  if (v.terms) q.set("terms", "1");
  if (v.notes) q.set("notes", "1");
  if (v.connect) q.set("connect", "1");
  const s = q.toString();
  return s ? `${ApiPaths.microsoftStart}?${s}` : ApiPaths.microsoftStart;
}

export function isSessionStatus(value: unknown): value is SessionStatus {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SessionStatus).signedIn === "boolean"
  );
}

export function isMcpRequest(url: URL) {
  return url.pathname === MCP_PATH;
}

type RequestPayloadLogin = {
  type: "LOGIN";
};

type RequestPayloadCode = {
  code: string;
  /** The required terms box on sign-up (decisions 0013). Checked, never stored. */
  acceptedTerms?: boolean;
  /** The optional build-notes box on sign-up (decisions 0011). */
  buildNotes?: boolean;
};

export function isRequestPayloadCode(
  data: unknown,
): data is RequestPayloadCode {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as any).code === "string"
  );
}

type RequestPayloadActive = {
  email: string;
};

export function isRequestPayloadActive(
  data: unknown,
): data is RequestPayloadActive {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as any).type === "ACTIVE" &&
    typeof (data as any).email === "string"
  );
}

type RequestPayloadRefresh = {
  type: "REFRESH";
  email: string;
};

export function isRequestPayloadRefresh(
  data: unknown,
): data is RequestPayloadRefresh {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as any).type === "REFRESH" &&
    typeof (data as any).email === "string"
  );
}

export type RequestPayload =
  | RequestPayloadLogin
  | RequestPayloadCode
  | RequestPayloadActive
  | RequestPayloadRefresh;

import { type ErrorPayload } from "./errors";
export { type ErrorPayload, isResponsePayloadError } from "./errors";

export type ResponsePayload =
  | ErrorPayload
  | ResponsePayloadLogin
  | ResponsePayloadProfile
  | ResponsePayloadActive;

type ResponsePayloadLogin = {
  type: "LOGIN";
  url: string;
};

export function isResponsePayloadLogin(
  data: unknown,
): data is ResponsePayloadLogin {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as any).type === "LOGIN" &&
    typeof (data as any).url === "string"
  );
}

export type ResponsePayloadProfile = {
  type: "PROFILE";
  email: string;
  login: string;
  /** True when this sign-in created the account, so the app runs onboarding;
      false for a returning user, who goes straight to their account page. */
  isNewUser: boolean;
};

export function isResponsePayloadProfile(
  data: unknown,
): data is ResponsePayloadProfile {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as any).type === "PROFILE" &&
    typeof (data as any).email === "string" &&
    typeof (data as any).login === "string"
  );
}

type ResponsePayloadActive = {
  type: "ACTIVE";
  email: string;
  loggedIn: boolean;
  expiresIn: number;
};

export function isResponsePayloadActive(
  data: unknown,
): data is ResponsePayloadActive {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as any).type === "ACTIVE" &&
    typeof (data as any).email === "string" &&
    typeof (data as any).loggedIn === "boolean" &&
    typeof (data as any).expiresIn === "number"
  );
}

/** Response of `GET /api/active`, as consumed by `src/server`. */
export interface ActiveSession {
  userEmail: string;
  karlEmail: string;
  /** False when Karl can no longer save to their storage. Absent = true. */
  driveConnected?: boolean;
  /** Where mail is saved (decisions/0016). Absent = Google Drive. */
  storage?: "gdrive" | "github" | "dropbox" | "microsoft";
  /** `owner/name` of the repo, or null while none is picked. */
  githubRepo?: string | null;
  /** True when this deployment has the GitHub App configured. */
  githubAvailable?: boolean;
  /** True when this deployment has the Dropbox App configured. */
  dropboxAvailable?: boolean;
  /** True when this deployment has the Microsoft App configured. */
  microsoftAvailable?: boolean;
}

export function isActiveSession(value: unknown): value is ActiveSession {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ActiveSession).userEmail === "string" &&
    typeof (value as ActiveSession).karlEmail === "string"
  );
}

/** Response of `GET /api/login`. */
export interface LoginUrl {
  url: string;
}

export function isLoginUrl(value: unknown): value is LoginUrl {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as LoginUrl).url === "string"
  );
}

/** Body of `POST /api/tokens` — mint a Personal Access Token. */
export type CreateTokenRequest = {
  name?: string;
  expiresInDays?: number;
};

export function isCreateTokenRequest(data: unknown): data is CreateTokenRequest {
  if (typeof data !== "object" || data === null) return false;
  const d = data as Record<string, unknown>;
  // A revoke payload carries `id`; never treat it as a create.
  if (d.id !== undefined) return false;
  if (d.name !== undefined && typeof d.name !== "string") return false;
  if (d.expiresInDays !== undefined && typeof d.expiresInDays !== "number")
    return false;
  return true;
}

/** Body of `POST /api/tokens/revoke`. */
export type RevokeTokenRequest = {
  id: number;
};

export function isRevokeTokenRequest(data: unknown): data is RevokeTokenRequest {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as RevokeTokenRequest).id === "number"
  );
}

/** A token as listed (never contains the raw token or its hash). */
export interface ApiTokenSummary {
  id: number;
  name: string;
  prefix: string;
  createdAt: number;
  expiresAt: number | null;
  lastUsedAt: number | null;
}

export function isApiTokenSummary(value: unknown): value is ApiTokenSummary {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ApiTokenSummary).id === "number" &&
    typeof (value as ApiTokenSummary).name === "string" &&
    typeof (value as ApiTokenSummary).prefix === "string" &&
    typeof (value as ApiTokenSummary).createdAt === "number" &&
    ((value as ApiTokenSummary).expiresAt === null ||
      typeof (value as ApiTokenSummary).expiresAt === "number") &&
    ((value as ApiTokenSummary).lastUsedAt === null ||
      typeof (value as ApiTokenSummary).lastUsedAt === "number")
  );
}

/**
 * Response of `POST /api/tokens`. The plaintext `token` is included only
 * here — it is never stored, so this is the sole chance to see it.
 */
export interface ApiTokenCreated extends ApiTokenSummary {
  token: string;
}

export function isApiTokenCreated(value: unknown): value is ApiTokenCreated {
  return (
    isApiTokenSummary(value) &&
    typeof (value as ApiTokenCreated).token === "string"
  );
}

export function isApiTokensList(value: unknown): value is ApiTokenSummary[] {
  return Array.isArray(value) && value.every(isApiTokenSummary);
}

/** Body of `POST /api/address`: the new readable part of the Karl address. */
export type ChangeAddressRequest = {
  name: string;
};

export function isChangeAddressRequest(
  data: unknown,
): data is ChangeAddressRequest {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as ChangeAddressRequest).name === "string"
  );
}

/** Response of `POST /api/address`: the full local part now in use. */
export interface ChangeAddressResponse {
  karlEmail: string;
}

export function isChangeAddressResponse(
  value: unknown,
): value is ChangeAddressResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ChangeAddressResponse).karlEmail === "string"
  );
}
