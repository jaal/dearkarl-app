import {
  type ActiveSession,
  ApiPaths,
  type ApiTokenCreated,
  type ApiTokenSummary,
  type GitHubRepos,
  type LoginUrl,
  type ResponsePayloadProfile,
  isActiveSession,
  isBuildNotesState,
  isAnalyticsObjectionState,
  isApiTokenCreated,
  isApiTokensList,
  isLoginUrl,
  isChangeAddressResponse,
  isResponsePayloadError,
  isResponsePayloadProfile,
  isSessionStatus,
} from "../shared/api";
import { ApiErrors } from "../shared/errors";

// Re-exported so this module remains the frontend's API client surface.
export type { ActiveSession, LoginUrl, ApiTokenCreated, ApiTokenSummary };
export { isActiveSession, isLoginUrl };

/** Signed in, but Karl's Google access is gone (revoked or expired): the
    user must reconnect Drive before mail can be saved again. */
export const DRIVE_ACCESS_LOST = "drive-access-lost" as const;

/** Google signed the user in but they left the Drive checkbox unticked. */
export const DRIVE_SCOPE_MISSING = "drive-scope-missing" as const;

export const getActiveSession = async (): Promise<
  ActiveSession | typeof DRIVE_ACCESS_LOST | null
> => {
  try {
    const response = await fetch(ApiPaths.active);
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (isResponsePayloadError(body) && body.code === ApiErrors.InvalidToken.code)
        return DRIVE_ACCESS_LOST;
      return null;
    }
    const result = await response.json();
    return isActiveSession(result) ? result : null;
  } catch {
    return null;
  }
};

export const getLoginUrl = async (): Promise<LoginUrl | null> => {
  try {
    const response = await fetch(ApiPaths.login);
    if (!response.ok) {
      console.info(await response.json());
      return null;
    }
    const result = await response.json();
    return isLoginUrl(result) ? result : null;
  } catch {
    return null;
  }
};

/** Whether this deployment offers GitHub sign-in; false when unsure. */
export const getGitHubAvailable = async (): Promise<boolean> => {
  try {
    const body = await (await fetch(ApiPaths.session)).json();
    return isSessionStatus(body) && body.githubAvailable === true;
  } catch {
    return false;
  }
};

/** Whether this deployment offers Dropbox sign-in; false when unsure. */
export const getDropboxAvailable = async (): Promise<boolean> => {
  try {
    const body = await (await fetch(ApiPaths.session)).json();
    return isSessionStatus(body) && body.dropboxAvailable === true;
  } catch {
    return false;
  }
};

/** Whether this deployment offers Microsoft sign-in; false when unsure. */
export const getMicrosoftAvailable = async (): Promise<boolean> => {
  try {
    const body = await (await fetch(ApiPaths.session)).json();
    return isSessionStatus(body) && body.microsoftAvailable === true;
  } catch {
    return false;
  }
};

/** Private repos the user's GitHub installation covers, or null on failure. */
export const listGitHubRepos = async (): Promise<GitHubRepos["repos"] | null> => {
  try {
    const response = await fetch(ApiPaths.githubRepos);
    if (!response.ok) return null;
    const body = (await response.json()) as GitHubRepos;
    return Array.isArray(body?.repos) ? body.repos : null;
  } catch {
    return null;
  }
};

/** Save to this repo. Returns its name, or null when refused. */
export const pickGitHubRepo = async (repoId: number): Promise<string | null> => {
  try {
    const response = await fetch(ApiPaths.githubRepo, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repoId }),
    });
    if (!response.ok) return null;
    return ((await response.json()) as { repo?: string }).repo ?? null;
  } catch {
    return null;
  }
};

/** Back to Google Drive. "google" = Karl needs Google access first. */
export const switchToDrive = async (): Promise<"ok" | "google" | "error"> => {
  try {
    const response = await fetch(ApiPaths.storageDrive, { method: "POST" });
    if (!response.ok) return "error";
    const body = (await response.json()) as { switched?: boolean; needsGoogle?: boolean };
    return body.switched ? "ok" : body.needsGoogle ? "google" : "error";
  } catch {
    return "error";
  }
};

export const logout = async () => {
  try {
    const response = await fetch(ApiPaths.logout);
    if (!response.ok) console.info(await response.json());
  } catch {}
};

/** Deletes the signed-in user's account. True when it is gone. */
export const deleteAccount = async (): Promise<boolean> => {
  try {
    const response = await fetch(ApiPaths.accountDelete, { method: "POST" });
    return response.ok;
  } catch {
    return false;
  }
};

/** The code exchange refused a new account: the terms box was not ticked. */
export const TERMS_NOT_ACCEPTED = "terms-not-accepted" as const;

export const requestToken = async (
  code: string,
  consents: { acceptedTerms: boolean; buildNotes: boolean } = {
    acceptedTerms: false,
    buildNotes: false,
  },
): Promise<
  ResponsePayloadProfile | typeof DRIVE_SCOPE_MISSING | typeof TERMS_NOT_ACCEPTED | null
> => {
  try {
    const response = await fetch(ApiPaths.code, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, ...consents }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (isResponsePayloadError(body) && body.code === ApiErrors.DriveScopeMissing.code)
        return DRIVE_SCOPE_MISSING;
      if (isResponsePayloadError(body) && body.code === ApiErrors.TermsNotAccepted.code)
        return TERMS_NOT_ACCEPTED;
      return null;
    }
    const result = await response.json();
    return isResponsePayloadProfile(result) ? result : null;
  } catch {
    return null;
  }
};

export const getBuildNotes = async (): Promise<boolean | null> => {
  try {
    const response = await fetch(ApiPaths.buildNotes);
    const body = await response.json();
    return response.ok && isBuildNotesState(body) ? body.subscribed : null;
  } catch {
    return null;
  }
};

export const setBuildNotes = async (subscribed: boolean): Promise<boolean | null> => {
  try {
    const response = await fetch(ApiPaths.buildNotes, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscribed }),
    });
    const body = await response.json();
    return response.ok && isBuildNotesState(body) ? body.subscribed : null;
  } catch {
    return null;
  }
};

/** The service-events objection (GDPR art. 21); null when it can't be read. */
export const getAnalyticsObjection = async (): Promise<boolean | null> => {
  try {
    const response = await fetch(ApiPaths.analyticsObjection);
    const body = await response.json();
    return response.ok && isAnalyticsObjectionState(body) ? body.objected : null;
  } catch {
    return null;
  }
};

export const setAnalyticsObjection = async (objected: boolean): Promise<boolean | null> => {
  try {
    const response = await fetch(ApiPaths.analyticsObjection, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objected }),
    });
    const body = await response.json();
    return response.ok && isAnalyticsObjectionState(body) ? body.objected : null;
  } catch {
    return null;
  }
};

export const createApiToken = async (
  name?: string,
  expiresInDays?: number,
): Promise<ApiTokenCreated | null> => {
  try {
    const response = await fetch(ApiPaths.tokens, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, expiresInDays }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    return isApiTokenCreated(result) ? result : null;
  } catch {
    return null;
  }
};

export const listApiTokens = async (): Promise<ApiTokenSummary[] | null> => {
  try {
    const response = await fetch(ApiPaths.tokens);
    if (!response.ok) return null;
    const result = await response.json();
    return isApiTokensList(result) ? result : null;
  } catch {
    return null;
  }
};

export const revokeApiToken = async (id: number): Promise<boolean> => {
  try {
    const response = await fetch(ApiPaths.tokensRevoke, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    return response.ok;
  } catch {
    return false;
  }
};

/** Changes the readable part of the Karl address. Returns the new local part,
    or the reason the server gave for refusing it. */
export const changeAddressName = async (
  name: string,
): Promise<{ karlEmail: string } | { error: string }> => {
  try {
    const response = await fetch(ApiPaths.address, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const result = await response.json();
    if (response.ok && isChangeAddressResponse(result))
      return { karlEmail: result.karlEmail };
    if (isResponsePayloadError(result)) return { error: result.msg };
  } catch {
    // fall through
  }
  return { error: "Could not change the address. Try again." };
};

/** Asks for a sign-in code by email. True when the server took the request
    (it answers the same whether or not the account exists). */
export const requestLoginCode = async (email: string): Promise<boolean> => {
  try {
    const response = await fetch(ApiPaths.loginEmail, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    return response.ok;
  } catch {
    return false;
  }
};

/** Whether the app reviewer's password login is switched on (reviewerLogin.ts). */
export const getPasswordLoginAvailable = async (): Promise<boolean> => {
  try {
    const body = (await (await fetch(ApiPaths.loginPassword)).json()) as { available?: unknown };
    return body?.available === true;
  } catch {
    return false;
  }
};

/** The app reviewer's login: "ok", "invalid", or "offline". */
export const loginWithPassword = async (
  email: string,
  password: string,
): Promise<"ok" | "invalid" | "offline"> => {
  try {
    const response = await fetch(ApiPaths.loginPassword, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (response.ok) return "ok";
    return response.status === 400 ? "invalid" : "offline";
  } catch {
    return "offline";
  }
};

/** Trades the mailed code for a session. "ok", "invalid" (wrong or expired
    code), or "offline" (the request itself failed). */
export const verifyLoginCode = async (
  email: string,
  code: string,
): Promise<"ok" | "invalid" | "offline"> => {
  try {
    const response = await fetch(ApiPaths.loginVerify, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    if (response.ok) return "ok";
    return response.status === 400 ? "invalid" : "offline";
  } catch {
    return "offline";
  }
};
