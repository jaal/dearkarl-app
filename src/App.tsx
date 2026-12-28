import React, { useEffect, useRef, useState } from "react";
import GitHubIcon from "./GitHubIcon";
import DropboxIcon from "./DropboxIcon";
import MicrosoftIcon from "./MicrosoftIcon";
import { Steps } from "./Steps";
import style from "./App.module.css";
import {
  deleteAccount,
  DRIVE_ACCESS_LOST,
  getActiveSession,
  getLoginUrl,
  getGitHubAvailable,
  getDropboxAvailable,
  getMicrosoftAvailable,
  logout,
  requestToken,
  TERMS_NOT_ACCEPTED,
  DRIVE_SCOPE_MISSING,
} from "./server";
import Account from "./Account";
import { dropboxStartUrl, gitHubStartUrl, microsoftStartUrl } from "../shared/api";
import Address from "./Address";
import Connect from "./Connect";
import CheckForMail from "./CheckForMail";
import SignInRefused from "./SignInRefused";
import Reconnect from "./Reconnect";
import Base from "./marketing/Base";
import usePageMeta from "./marketing/usePageMeta";

function navigateTo(url: string) {
  window.location.href = url;
}

// Where a signed-in user lands. Onboarding (address → connect → checkmail)
// runs only right after the sign-in that created the account; everyone else —
// a returning user, a new tab, a reconnect — goes straight to the account page.
const STAGE_KEY = "dk_flow_stage";
// Set (to a timestamp) when the user starts a reconnect from /app/reconnect.
// If they abandon Google's consent screen it would linger, so it only counts
// when Google sends them back within RECONNECT_TTL_MS.
const RECONNECT_KEY = "dk_reconnecting";
const RECONNECT_TTL_MS = 15 * 60 * 1000;
// One-shot flags set by the OAuth callback and read by the page it lands on.
const RECONNECTED_KEY = "dk_reconnected";
// Set when the sign-up screen led to an account that already existed.
const EXISTING_ACCOUNT_KEY = "dk_existing_account";
const SIGNIN_FAILED_KEY = "dk_signin_failed";
const DRIVE_MISSING_KEY = "dk_drive_missing";
const ACCOUNT_DELETED_KEY = "dk_account_deleted";
// The sign-up boxes, carried across the trip to Google and sent with the code.
const TERMS_KEY = "dk_signup_terms";
const BUILD_NOTES_KEY = "dk_signup_build_notes";
const TERMS_MISSING_KEY = "dk_terms_missing";

const PAGE_TITLE = "Your account — dearkarl";
const PAGE_DESCRIPTION =
  "Sign in with Google, get your Karl address, and connect Claude Code.";

const TERMS_MISSING_MESSAGE =
  "To create an account, tick “I accept the Terms of use” and continue again.";
const SIGNIN_FAILED_MESSAGE =
  "Google sign-in didn't go through. Please try again.";
const DRIVE_MISSING_MESSAGE =
  "Google didn't give Karl access to your Drive folder. Try again and tick the Drive box on Google's screen.";

/**
 * What /api/github/callback came back with (worker/api/github.ts). A "_new"
 * ending means an account was just made: it starts onboarding.
 */
const GITHUB_ERRORS: Record<string, string> = {
  failed: "GitHub sign-in didn't go through. Please try again.",
  cancelled: "GitHub sign-in was cancelled. Nothing was changed.",
  terms: TERMS_MISSING_MESSAGE,
  no_verified_email:
    "GitHub has no verified primary email address for your account. Verify one in GitHub's email settings, then try again.",
  email_mismatch:
    "Your GitHub account's primary email isn't the one you're signed in with here, so GitHub wasn't connected.",
};
const GITHUB_NOTICES: Record<string, string> = {
  connected: "GitHub connected. Karl now saves your mail to the repo below.",
  pick_repo: "GitHub connected. Pick the repo Karl should save to.",
  no_private_repo:
    "GitHub connected, but the DearKarl app has no private repo yet. Karl won't write to a public one.",
};

/**
 * What /api/dropbox/callback came back with (worker/api/dropbox.ts). A "_new"
 * ending means an account was just made: it starts onboarding.
 */
const DROPBOX_ERRORS: Record<string, string> = {
  failed: "Dropbox sign-in didn't go through. Please try again.",
  cancelled: "Dropbox sign-in was cancelled. Nothing was changed.",
  terms: TERMS_MISSING_MESSAGE,
  no_write_scope:
    "Dropbox didn't grant Karl the folder-scoped access it needs. Try again and allow the folder access on Dropbox's screen.",
  email_mismatch:
    "Your Dropbox account's email isn't the one you're signed in with here, so Dropbox wasn't connected.",
};
const DROPBOX_NOTICES: Record<string, string> = {
  connected: "Dropbox connected. Karl now saves your mail to the dearkarl folder.",
};

/**
 * What /api/microsoft/callback came back with (worker/api/microsoft.ts). A "_new"
 * ending means an account was just made: it starts onboarding.
 */
const MICROSOFT_ERRORS: Record<string, string> = {
  failed: "Microsoft sign-in didn't go through. Please try again.",
  cancelled: "Microsoft sign-in was cancelled. Nothing was changed.",
  terms: TERMS_MISSING_MESSAGE,
  no_write_scope:
    "Microsoft didn't grant Karl the folder-scoped access it needs. Try again and allow the OneDrive folder access on Microsoft's screen.",
  email_mismatch:
    "Your Microsoft account's email isn't the one you're signed in with here, so Microsoft wasn't connected.",
};
const MICROSOFT_NOTICES: Record<string, string> = {
  connected: "Microsoft connected. Karl now saves your mail to the dearkarl folder.",
};

/** Reads ?dropbox=… once and removes it from the address bar. */
function takeDropboxOutcome(): string | null {
  try {
    const url = new URL(window.location.href);
    const v = url.searchParams.get("dropbox");
    if (v === null) return null;
    url.searchParams.delete("dropbox");
    window.history.replaceState({}, "", url.pathname + url.search);
    return v;
  } catch {
    return null;
  }
}

/** Reads ?github=… once and removes it from the address bar. */
function takeGitHubOutcome(): string | null {
  try {
    const url = new URL(window.location.href);
    const v = url.searchParams.get("github");
    if (v === null) return null;
    url.searchParams.delete("github");
    window.history.replaceState({}, "", url.pathname + url.search);
    return v;
  } catch {
    return null;
  }
}

/** Reads ?microsoft=… once and removes it from the address bar. */
function takeMicrosoftOutcome(): string | null {
  try {
    const url = new URL(window.location.href);
    const v = url.searchParams.get("microsoft");
    if (v === null) return null;
    url.searchParams.delete("microsoft");
    window.history.replaceState({}, "", url.pathname + url.search);
    return v;
  } catch {
    return null;
  }
}

type Stage = "address" | "connect" | "checkmail" | "account";

function readStage(): Stage {
  try {
    // "destination" is the old first step (Drive was the only choice, so it
    // went); a tab still holding it just starts at the address.
    const stored = sessionStorage.getItem(STAGE_KEY);
    return stored === "address" || stored === "destination" ? "address" : "account";
  } catch {
    return "account";
  }
}

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSession(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Storage unavailable; the app still works for this page view.
  }
}

/** Reads and clears a one-shot flag. */
function takeFlag(key: string): boolean {
  const v = readSession(key) === "1";
  writeSession(key, null);
  return v;
}

/** True if a reconnect was started recently; clears the marker either way. */
function takePendingReconnect(): boolean {
  const started = Number(readSession(RECONNECT_KEY));
  writeSession(RECONNECT_KEY, null);
  return started > 0 && Date.now() - started < RECONNECT_TTL_MS;
}

// OAuth codes this page has already started exchanging. React's StrictMode
// runs effects twice in development, and a code is single-use: the second
// exchange would fail (or race the first into a duplicate insert).
const exchangedCodes = new Set<string>();

/** For tests, which reuse codes across cases. */
export function resetExchangedCodes(): void {
  exchangedCodes.clear();
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function ContinueIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-2.6-6.3" />
      <path d="M21 12h-8" />
    </svg>
  );
}

function App(props: {
  code: string | null;
  /** True when Google redirected back with an OAuth error, i.e. the user
      declined the consent (access_denied) rather than granting it. */
  refused?: boolean;
  /** /app/reconnect: Karl lost access to the user's Drive and they came from
      the "sign in again" mail to renew it. */
  reconnect?: boolean;
}): React.JSX.Element {
  const [activeSession, setActiveSession] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [karlEmail, setKarlEmail] = useState("");
  const [error, setError] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  // Set when Continue is pressed with the terms unticked: shows the tip and
  // marks the box, which also gets focus.
  const [nudge, setNudge] = useState(false);
  const termsBox = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>(readStage);
  const [reconnected, setReconnected] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const [driveMissing, setDriveMissing] = useState(false);
  const [driveConnected, setDriveConnected] = useState(true);
  const [storage, setStorage] = useState<"gdrive" | "github" | "dropbox" | "microsoft">("gdrive");
  const [githubRepo, setGithubRepo] = useState<string | null>(null);
  const [githubAvailable, setGithubAvailable] = useState(false);
  const [dropboxAvailable, setDropboxAvailable] = useState(false);
  const [microsoftAvailable, setMicrosoftAvailable] = useState(false);
  const [githubNotice, setGithubNotice] = useState("");
  const [dropboxNotice, setDropboxNotice] = useState("");
  const [microsoftNotice, setMicrosoftNotice] = useState("");

  const goToAccount = () => {
    setStage("account");
    writeSession(STAGE_KEY, "account");
  };

  const loginGoogle = async () => {
    setError("");
    setBusy(true);
    writeSession(RECONNECT_KEY, props.reconnect ? String(Date.now()) : null);
    if (props.reconnect) {
      // A reconnect makes no account; old sign-up answers must not ride along.
      writeSession(TERMS_KEY, null);
      writeSession(BUILD_NOTES_KEY, null);
    }

    const loginUrl = await getLoginUrl();
    if (!loginUrl) {
      setError("Could not reach Dear Karl. Check your connection and retry.");
      setBusy(false);
      return;
    }
    navigateTo(loginUrl.url);
    setBusy(false);
  };

  /** The sign-up screen's GitHub button: same gate, then off to GitHub. */
  const signUpGitHub = () => {
    if (!acceptedTerms) {
      setNudge(true);
      termsBox.current?.focus();
      return;
    }
    navigateTo(gitHubStartUrl({ terms: true, notes: newsletter }));
  };

  /** The sign-up screen's Dropbox button: same gate, then off to Dropbox. */
  const signUpDropbox = () => {
    if (!acceptedTerms) {
      setNudge(true);
      termsBox.current?.focus();
      return;
    }
    navigateTo(dropboxStartUrl({ terms: true, notes: newsletter }));
  };

  /** The sign-up screen's Microsoft button: same gate, then off to Microsoft. */
  const signUpMicrosoft = () => {
    if (!acceptedTerms) {
      setNudge(true);
      termsBox.current?.focus();
      return;
    }
    navigateTo(microsoftStartUrl({ terms: true, notes: newsletter }));
  };

  /** The sign-up screen's button: remember both boxes, then go to Google. */
  const signUpGoogle = () => {
    if (!acceptedTerms) {
      setNudge(true);
      termsBox.current?.focus();
      return;
    }
    writeSession(TERMS_KEY, "1");
    writeSession(BUILD_NOTES_KEY, newsletter ? "1" : null);
    return loginGoogle();
  };

  const logoutGoogle = async () => {
    setBusy(true);
    writeSession(STAGE_KEY, null);
    await logout();
    navigateTo("/app");
  };

  const deleteAccountGoogle = async () => {
    setError("");
    setBusy(true);
    if (!(await deleteAccount())) {
      setError("Could not delete your account. Please try again.");
      setBusy(false);
      return;
    }
    writeSession(STAGE_KEY, null);
    writeSession(ACCOUNT_DELETED_KEY, "1");
    navigateTo("/app");
  };

  const initToken = async (code: string) => {
    setError("");
    setBusy(true);

    window.history.replaceState({}, "", "/app");
    const reconnecting = takePendingReconnect();
    const profile = await requestToken(code, {
      acceptedTerms: readSession(TERMS_KEY) === "1",
      buildNotes: readSession(BUILD_NOTES_KEY) === "1",
    });
    if (profile === TERMS_NOT_ACCEPTED) {
      writeSession(TERMS_KEY, null);
      writeSession(BUILD_NOTES_KEY, null);
      writeSession(TERMS_MISSING_KEY, "1");
      setBusy(false);
      navigateTo("/app");
      return;
    }
    if (profile === DRIVE_SCOPE_MISSING) {
      // Signed in, but the Drive checkbox was left empty: no account was
      // made (or the old tokens were kept), so ask for the consent again.
      writeSession(DRIVE_MISSING_KEY, "1");
      if (reconnecting) writeSession(RECONNECT_KEY, String(Date.now()));
      setBusy(false);
      navigateTo(reconnecting ? "/app/reconnect" : "/app");
      return;
    }
    if (!profile) {
      // The code exchange failed: say so on the page the user started from,
      // instead of silently dropping them back on the sign-in screen.
      writeSession(SIGNIN_FAILED_KEY, "1");
      setBusy(false);
      navigateTo(reconnecting ? "/app/reconnect" : "/app");
      return;
    }
    // The sign-up screen sets TERMS_KEY; the log-in page and reconnects don't.
    const cameFromSignUp = readSession(TERMS_KEY) === "1";
    writeSession(TERMS_KEY, null);
    writeSession(BUILD_NOTES_KEY, null);
    if (cameFromSignUp && !profile.isNewUser && !reconnecting)
      writeSession(EXISTING_ACCOUNT_KEY, "1");
    // A brand-new account runs onboarding; an existing one (including a
    // reconnect) goes to the account page.
    writeSession(STAGE_KEY, profile.isNewUser ? "address" : "account");
    if (reconnecting) writeSession(RECONNECTED_KEY, "1");
    setBusy(false);
    navigateTo("/app");
  };

  // No busy flag here: every page except /app/reconnect shows "Loading…"
  // until this finishes, and the reconnect button must not look dead while
  // the session check (only used to show the user's email) is in flight.
  const init = async () => {
    if (takeFlag(SIGNIN_FAILED_KEY)) setError(SIGNIN_FAILED_MESSAGE);
    if (takeFlag(TERMS_MISSING_KEY)) setError(TERMS_MISSING_MESSAGE);
    const gh = takeGitHubOutcome();
    if (gh !== null) {
      const base = gh.replace(/_new$/, "");
      if (GITHUB_ERRORS[base]) setError(GITHUB_ERRORS[base]);
      else if (base === "existing") {
        setExistingAccount(true);
        goToAccount();
      } else if (gh.endsWith("_new")) {
        setStage("address");
        writeSession(STAGE_KEY, "address");
      } else if (GITHUB_NOTICES[base]) {
        setGithubNotice(GITHUB_NOTICES[base]);
        goToAccount();
      }
    }
    const db = takeDropboxOutcome();
    if (db !== null) {
      const base = db.replace(/_new$/, "");
      if (DROPBOX_ERRORS[base]) setError(DROPBOX_ERRORS[base]);
      else if (base === "existing") {
        setExistingAccount(true);
        goToAccount();
      } else if (base === "new") {
        setStage("address");
        writeSession(STAGE_KEY, "address");
      } else if (DROPBOX_NOTICES[base]) {
        setDropboxNotice(DROPBOX_NOTICES[base]);
        goToAccount();
      }
    }
    const ms = takeMicrosoftOutcome();
    if (ms !== null) {
      const base = ms.replace(/_new$/, "");
      if (MICROSOFT_ERRORS[base]) setError(MICROSOFT_ERRORS[base]);
      else if (base === "existing") {
        setExistingAccount(true);
        goToAccount();
      } else if (base === "new") {
        setStage("address");
        writeSession(STAGE_KEY, "address");
      } else if (MICROSOFT_NOTICES[base]) {
        setMicrosoftNotice(MICROSOFT_NOTICES[base]);
        goToAccount();
      }
    }
    // One-shot flags only ever switch a notice on: StrictMode runs this twice
    // in development, and the second run finds them already taken.
    if (takeFlag(ACCOUNT_DELETED_KEY)) setAccountDeleted(true);
    if (takeFlag(DRIVE_MISSING_KEY)) {
      if (props.reconnect) setError(DRIVE_MISSING_MESSAGE);
      else setDriveMissing(true);
    }
    const session = await getActiveSession();
    if (session === DRIVE_ACCESS_LOST) {
      // Signed in, but Karl can no longer reach their Drive: the only useful
      // page is the reconnect one (which itself just shows the button).
      if (!props.reconnect) {
        window.location.replace("/app/reconnect");
        return;
      }
      setActiveSession(false);
      setLoading(false);
      return;
    }
    if (session) {
      setActiveSession(true);
      setUserEmail(session.userEmail);
      setKarlEmail(session.karlEmail);
      setDriveConnected(session.driveConnected !== false);
      setStorage(session.storage ?? "gdrive");
      setGithubRepo(session.githubRepo ?? null);
      setGithubAvailable(session.githubAvailable === true);
      setDropboxAvailable(session.dropboxAvailable === true);
      setMicrosoftAvailable(session.microsoftAvailable === true);
      if (takeFlag(RECONNECTED_KEY) && session.driveConnected !== false)
        setReconnected(true);
      if (takeFlag(EXISTING_ACCOUNT_KEY)) setExistingAccount(true);
    } else {
      setActiveSession(false);
      setUserEmail("");
      setKarlEmail("");
      setGithubAvailable(await getGitHubAvailable());
      setDropboxAvailable(await getDropboxAvailable());
      setMicrosoftAvailable(await getMicrosoftAvailable());
    }
    setLoading(false);
  };

  useEffect(() => {
    if (props.code) {
      if (exchangedCodes.has(props.code)) return;
      exchangedCodes.add(props.code);
      initToken(props.code);
    } else {
      init();
    }
    return () => {};
  }, []);

  usePageMeta({ title: PAGE_TITLE, description: PAGE_DESCRIPTION });

  // Same frame as the marketing pages (brand bar, paper, footer), so the
  // site and the app read as one place.
  return (
    <Base
      title={PAGE_TITLE}
      description={PAGE_DESCRIPTION}
      authNav={false}
      badge={activeSession ? "Signed in" : "Free while it's new"}
    >
      <div className="app">
        {props.reconnect ? (
          <Reconnect
            userEmail={userEmail}
            error={error}
            busy={busy}
            onReconnect={loginGoogle}
          />
        ) : loading ? (
          <p className="small">Loading…</p>
        ) : !activeSession ? (
          props.refused || driveMissing ? (
            <SignInRefused
              driveUnticked={driveMissing && !props.refused}
              onRetry={
                driveMissing && !props.refused
                  ? loginGoogle
                  : () =>
                      navigateTo(takePendingReconnect() ? "/app/reconnect" : "/app")
              }
            />
          ) : (
            <>
              {accountDeleted && (
                <div className="card narrow" role="status">
                  <h1>Your account is deleted</h1>
                  <p className="lede">
                    Your Karl address no longer works and Karl no longer has
                    access to your Drive. The dearkarl folder and its files are
                    still in your Drive, and stay yours.
                  </p>
                </div>
              )}
              <Steps current={1} />

            <div className="card narrow">
              <h1>
                {githubAvailable && dropboxAvailable && microsoftAvailable
                  ? "Sign in with Google, GitHub, Dropbox or Microsoft"
                  : githubAvailable && dropboxAvailable
                    ? "Sign in with Google, GitHub or Dropbox"
                    : githubAvailable && microsoftAvailable
                      ? "Sign in with Google, GitHub or Microsoft"
                      : dropboxAvailable && microsoftAvailable
                        ? "Sign in with Google, Dropbox or Microsoft"
                        : githubAvailable
                          ? "Sign in with Google or GitHub"
                          : dropboxAvailable
                            ? "Sign in with Google or Dropbox"
                            : microsoftAvailable
                              ? "Sign in with Google or Microsoft"
                              : "Sign in with Google"}
              </h1>

              <ul className="fence">
                <li>
                  <span className="ic yes">
                    <CheckIcon />
                  </span>
                  <span>
                    Karl can see: <b>one folder, the one he creates.</b>
                  </span>
                </li>
                <li>
                  <span className="ic no">
                    <XIcon />
                  </span>
                  <span>
                    Karl cannot see: <b>the rest of your Drive.</b>
                  </span>
                </li>
                {githubAvailable && (
                  <li>
                    <span className="ic yes">
                      <CheckIcon />
                    </span>
                    <span>
                      With GitHub instead: <b>one private repo you pick</b>, and
                      none of your other repos.
                    </span>
                  </li>
                )}
                {dropboxAvailable && (
                  <li>
                    <span className="ic yes">
                      <CheckIcon />
                    </span>
                    <span>
                      With Dropbox instead: <b>the dearkarl folder</b>, and
                      nothing else in your Dropbox.
                    </span>
                  </li>
                )}
                {microsoftAvailable && (
                  <li>
                    <span className="ic yes">
                      <CheckIcon />
                    </span>
                    <span>
                      With Microsoft instead: <b>the dearkarl folder</b> in your
                      OneDrive app folder, and nothing else.
                    </span>
                  </li>
                )}
                <li>
                  <span className="ic">
                    <LockIcon />
                  </span>
                  <span>
                    Karl never asks for: <b>your mailbox.</b>
                  </span>
                </li>
              </ul>

              {error && (
                <p role="alert" className={style.error}>
                  {error}
                </p>
              )}

              <div className="btn-row">
                {/* Not `disabled` while the terms are unticked: a disabled
                    button gets no hover, focus or click, so it could not say
                    why it is off. aria-disabled keeps it announced as off. */}
                <span className="cta-wrap">
                  <button
                    className={acceptedTerms ? "btn" : "btn is-off"}
                    data-attr="signup-google"
                    onClick={signUpGoogle}
                    disabled={busy}
                    aria-disabled={!acceptedTerms}
                    aria-describedby={acceptedTerms ? undefined : "terms-tip"}
                  >
                    <ContinueIcon />
                    Continue with Google
                  </button>
                  {githubAvailable && (
                    <button
                      className={acceptedTerms ? "btn" : "btn is-off"}
                      data-attr="signup-github"
                      onClick={signUpGitHub}
                      disabled={busy}
                      aria-disabled={!acceptedTerms}
                      aria-describedby={acceptedTerms ? undefined : "terms-tip"}
                      style={{ marginLeft: 8 }}
                    >
                      <GitHubIcon />
                      Continue with GitHub
                    </button>
                  )}
                  {dropboxAvailable && (
                    <button
                      className={acceptedTerms ? "btn" : "btn is-off"}
                      data-attr="signup-dropbox"
                      onClick={signUpDropbox}
                      disabled={busy}
                      aria-disabled={!acceptedTerms}
                      aria-describedby={acceptedTerms ? undefined : "terms-tip"}
                      style={{ marginLeft: 8 }}
                    >
                      <DropboxIcon />
                      Continue with Dropbox
                    </button>
                  )}
                  {microsoftAvailable && (
                    <button
                      className={acceptedTerms ? "btn" : "btn is-off"}
                      data-attr="signup-microsoft"
                      onClick={signUpMicrosoft}
                      disabled={busy}
                      aria-disabled={!acceptedTerms}
                      aria-describedby={acceptedTerms ? undefined : "terms-tip"}
                      style={{ marginLeft: 8 }}
                    >
                      <MicrosoftIcon />
                      Continue with Microsoft
                    </button>
                  )}
                  {!acceptedTerms && (
                    <span
                      id="terms-tip"
                      role="status"
                      className={nudge ? "cta-tip show" : "cta-tip"}
                    >
                      First tick “I accept the Terms of use” below.
                    </span>
                  )}
                </span>
              </div>

              <label className={nudge ? "optin nudge" : "optin"}>
                <input
                  ref={termsBox}
                  type="checkbox"
                  name="terms"
                  value="1"
                  required
                  aria-required="true"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (e.target.checked) setNudge(false);
                  }}
                />
                <span className="optin-t">
                  I accept the{" "}
                  <a href="/terms#en" target="_blank" rel="noopener">
                    Terms of use
                  </a>
                  . <span className="optin-req">Required</span>
                  <span className="optin-d">
                    How we handle your data is in the{" "}
                    <a href="/privacy#en" target="_blank" rel="noopener">
                      Privacy notice
                    </a>
                    .
                  </span>
                </span>
              </label>

              <label className="optin">
                <input
                  type="checkbox"
                  name="newsletter"
                  value="1"
                  checked={newsletter}
                  onChange={(e) => setNewsletter(e.target.checked)}
                />
                <span className="optin-t">
                  Send me build notes, now and then.{" "}
                  <span className="optin-req">Optional</span>
                  <span className="optin-d">
                    Occasional email about what changed. Nothing to do with
                    running the product, and one click gets you off the list.
                    Leave it unticked and we never write your address down.
                  </span>
                </span>
              </label>

              <p className="small" style={{ marginTop: 16 }}>
                Scope <code>drive.file</code> — the one that lets an app touch
                only the files it created. You can cut this off from your Google
                account, or from your account page, at any time.
              </p>
            </div>
            <p className="switch-auth">
              Already have an account? <a href="/login" data-attr="signup-to-login">Log in</a>
            </p>
            </>
          )
        ) : stage === "address" ? (
          <Address
            karlEmail={karlEmail}
            userEmail={userEmail}
            storage={storage}
            githubRepo={githubRepo}
            onNext={() => setStage("connect")}
          />
        ) : stage === "connect" ? (
          <Connect
            karlEmail={karlEmail}
            userEmail={userEmail}
            storage={storage}
            githubRepo={githubRepo}
            onNext={() => setStage("checkmail")}
          />
        ) : stage === "checkmail" ? (
          <CheckForMail onDone={goToAccount} />
        ) : (
          <Account
            karlEmail={karlEmail}
            userEmail={userEmail}
            reconnected={reconnected}
            existingAccount={existingAccount}
            driveConnected={driveConnected}
            storage={storage}
            githubRepo={githubRepo}
            githubAvailable={githubAvailable}
            dropboxAvailable={dropboxAvailable}
            microsoftAvailable={microsoftAvailable}
            onStorageChanged={() => {
              setGithubNotice("");
              setDropboxNotice("");
              setMicrosoftNotice("");
              init();
            }}
            notice={githubNotice}
            dropboxNotice={dropboxNotice}
            microsoftNotice={microsoftNotice}
            error={error}
            busy={busy}
            onLogout={logoutGoogle}
            onDeleteAccount={deleteAccountGoogle}
            onAddressChanged={setKarlEmail}
          />
        )}
      </div>
    </Base>
  );
}

export default App;
