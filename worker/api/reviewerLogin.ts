import UsersDB from "../db";
import ErrorResponse, { ApiErrors } from "./errors";
import { normalizeEmail } from "./emailLogin";
import { SESSION_MAX_AGE, sessionCookie } from "./login";
import { ApiPaths, isPasswordLogin, type PasswordLoginAvailability } from "../../shared/api";

/**
 * A password login for exactly one account: the one app-directory reviewers
 * use (OpenAI's review needs "a login and password", with no emailed codes).
 * Spec: dearkarl-lab/docs/reviewer-login.md.
 *
 * It exists only while the Worker secret REVIEWER_LOGIN is set, as
 * "<email> <sha256-hex-of-password>". Unset, the route answers 404 to a login
 * and `{available: false}` to the login page, which then shows no link.
 *
 * No attempt counter: the password is 32 random characters, and a counter on
 * one known address would let anyone lock the reviewer out mid-review.
 */

export interface ReviewerEnv {
  DB: Env["DB"];
  REVIEWER_LOGIN?: string;
}

interface Reviewer {
  email: string;
  hash: string;
}

/** The secret, parsed; null when unset or not "<email> <64 hex>". */
export function readReviewer(raw: string | undefined): Reviewer | null {
  const parts = (raw ?? "").trim().split(/\s+/);
  if (parts.length !== 2) return null;
  const email = normalizeEmail(parts[0]);
  const hash = parts[1].toLowerCase();
  if (!email || !/^[0-9a-f]{64}$/.test(hash)) return null;
  return { email, hash };
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares two equal-length hex strings without stopping at the first difference. */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isPasswordLoginPath(url: URL): boolean {
  return url.pathname === ApiPaths.loginPassword;
}

export async function reviewerLoginHandler(request: Request, env: ReviewerEnv): Promise<Response> {
  const reviewer = readReviewer(env.REVIEWER_LOGIN);

  if (request.method === "GET") {
    const body: PasswordLoginAvailability = { available: reviewer !== null };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  if (request.method !== "POST" || !reviewer) return new ErrorResponse(ApiErrors.InvalidRequest);

  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    // falls through to the shape check
  }
  if (!isPasswordLogin(payload)) return new ErrorResponse(ApiErrors.InvalidRequest);

  // Hash first, compare both, then decide: the answer takes as long, and
  // says the same, whichever part was wrong.
  const email = normalizeEmail(payload.email) ?? "";
  const hash = await sha256Hex(payload.password);
  const ok = sameHex(hash, reviewer.hash) && email === reviewer.email;
  if (!ok) return new ErrorResponse(ApiErrors.LoginCodeInvalid);

  const users = new UsersDB(env.DB);
  // The account is made the normal way (Google or GitHub); this only logs in.
  if (!(await users.getUser(email))) return new ErrorResponse(ApiErrors.LoginCodeInvalid);

  const sid = crypto.randomUUID();
  await users.setSession(email, sid);
  return new Response(JSON.stringify({ loggedIn: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Set-Cookie": sessionCookie(sid, SESSION_MAX_AGE),
    },
  });
}
