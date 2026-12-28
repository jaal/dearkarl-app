import React, { useEffect, useState } from "react";
import GitHubIcon from "./GitHubIcon";
import DropboxIcon from "./DropboxIcon";
import MicrosoftIcon from "./MicrosoftIcon";
import style from "./App.module.css";
import {
  getDropboxAvailable,
  getGitHubAvailable,
  getMicrosoftAvailable,
  getPasswordLoginAvailable,
  loginWithPassword,
  requestLoginCode,
  verifyLoginCode,
} from "./server";
import { dropboxStartUrl, gitHubStartUrl, microsoftStartUrl } from "../shared/api";
import Base from "./marketing/Base";
import usePageMeta from "./marketing/usePageMeta";
import useSignedIn from "./marketing/useSignedIn";

const PAGE_TITLE = "Log in — dearkarl";
const PAGE_DESCRIPTION =
  "Log in to your DearKarl account with a one-time code sent to your email.";

function navigateTo(url: string) {
  window.location.href = url;
}

/** Where to go after logging in: back to a Claude connector's consent page
    (/authorize?…) when it sent us here, else the account. Nothing else is
    accepted, so ?next= can't send anyone off-site. */
function afterLogin(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? "";
  return next.startsWith("/authorize?") ? next : "/app";
}

/**
 * /login: returning users get a one-time code by email, or sign in with
 * GitHub when the deployment offers it. New accounts are made at /app, where
 * the terms box is.
 */
export default function Login(): React.JSX.Element {
  usePageMeta({ title: PAGE_TITLE, description: PAGE_DESCRIPTION });
  const signedIn = useSignedIn();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resent, setResent] = useState(false);
  const [githubAvailable, setGithubAvailable] = useState(false);
  const [dropboxAvailable, setDropboxAvailable] = useState(false);
  const [microsoftAvailable, setMicrosoftAvailable] = useState(false);
  // The app reviewer's password login: offered only while the server has it
  // switched on (dearkarl-lab/docs/reviewer-login.md).
  const [passwordAvailable, setPasswordAvailable] = useState(false);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    getGitHubAvailable().then(setGithubAvailable);
    getDropboxAvailable().then(setDropboxAvailable);
    getMicrosoftAvailable().then(setMicrosoftAvailable);
    getPasswordLoginAvailable().then(setPasswordAvailable);
  }, []);

  // Already logged in: nothing to do here.
  useEffect(() => {
    if (signedIn) navigateTo(afterLogin());
  }, [signedIn]);

  const sendCode = async (address: string) => {
    setError("");
    setBusy(true);
    const ok = await requestLoginCode(address);
    setBusy(false);
    if (!ok) {
      setError("Could not send the code. Check the address and try again.");
      return false;
    }
    return true;
  };

  const onEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (await sendCode(address)) {
      setSentTo(address);
      setCode("");
      setResent(false);
    }
  };

  const onPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const result = await loginWithPassword(email.trim(), password);
    if (result === "ok") {
      navigateTo(afterLogin());
      return;
    }
    setBusy(false);
    setError(
      result === "invalid"
        ? "That email and password don't match the reviewer account."
        : "Could not reach Dear Karl. Check your connection and retry.",
    );
  };

  const onCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sentTo) return;
    setError("");
    setBusy(true);
    const result = await verifyLoginCode(sentTo, code);
    if (result === "ok") {
      navigateTo(afterLogin());
      return;
    }
    setBusy(false);
    setError(
      result === "invalid"
        ? "That code is wrong or has expired. Check the latest email, or send a new code."
        : "Could not reach Dear Karl. Check your connection and retry.",
    );
  };

  return (
    <Base title={PAGE_TITLE} description={PAGE_DESCRIPTION} authNav={false}>
      <div className="app">
        <div className="card narrow">
          <h1>Log in</h1>
          {afterLogin() !== "/app" && (
            <p className="notice" role="status">
              Log in to connect your AI app to your Karl folder. You'll come back to
              approve it.
            </p>
          )}
          {usePassword ? (
            <form onSubmit={onPassword}>
              <p className="lede">
                For app-directory reviewers only: this works for one test
                account, with the password we gave you.
              </p>
              <label className="login-label">
                <span>Email</span>
                <input
                  className="field"
                  type="email"
                  name="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="login-label">
                <span>Password</span>
                <input
                  className="field"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && <p role="alert" className={style.error}>{error}</p>}
              <div className="btn-row">
                <button className="btn" type="submit" data-attr="login-submit-password" disabled={busy}>
                  Log in
                </button>
              </div>
              <p className="small" style={{ marginTop: 16 }}>
                <a
                  href="/login"
                  onClick={(e) => {
                    e.preventDefault();
                    setUsePassword(false);
                    setPassword("");
                    setError("");
                  }}
                >
                  Log in with an emailed code instead
                </a>
              </p>
            </form>
          ) : sentTo === null ? (
            <form onSubmit={onEmail}>
              <p className="lede">
                Enter the address you signed up with. We'll email you a
                one-time code.
              </p>
              <label className="login-label">
                <span>Email</span>
                <input
                  className="field"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {error && <p role="alert" className={style.error}>{error}</p>}
              <div className="btn-row">
                <button className="btn" type="submit" data-attr="login-send-code" disabled={busy}>
                  Email me a code
                </button>
                {/* Not while connecting Claude: GitHub returns to /app, which
                    would drop the pending approval. */}
                {githubAvailable && afterLogin() === "/app" && (
                  <a className="btn ghost" data-attr="login-github" href={gitHubStartUrl({})}>
                    <GitHubIcon />
                    Log in with GitHub
                  </a>
                )}
                {dropboxAvailable && afterLogin() === "/app" && (
                  <a className="btn ghost" data-attr="login-dropbox" href={dropboxStartUrl({})}>
                    <DropboxIcon />
                    Log in with Dropbox
                  </a>
                )}
                {microsoftAvailable && afterLogin() === "/app" && (
                  <a className="btn ghost" data-attr="login-microsoft" href={microsoftStartUrl({})}>
                    <MicrosoftIcon />
                    Log in with Microsoft
                  </a>
                )}
              </div>
              {passwordAvailable && (
                <p className="small" style={{ marginTop: 16 }}>
                  <a
                    href="/login"
                    data-attr="login-reviewer-password"
                    style={{ display: "inline-block", minHeight: 24 }} /* WCAG 2.2 target size */
                    onClick={(e) => {
                      e.preventDefault();
                      setUsePassword(true);
                      setError("");
                    }}
                  >
                    App reviewer? Log in with a password
                  </a>
                </p>
              )}
            </form>
          ) : (
            <form onSubmit={onCode}>
              <p className="lede">
                If <b>{sentTo}</b> has a DearKarl account, a 6-digit code is on
                its way. It works for 10 minutes.
              </p>
              <label className="login-label">
                <span>Code</span>
                <input
                  className="field"
                  type="text"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]{6,7}"
                  maxLength={7}
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              {error && <p role="alert" className={style.error}>{error}</p>}
              {resent && !error && (
                <p className="small" role="status">
                  A new code is on its way (at most one a minute).
                </p>
              )}
              <div className="btn-row">
                <button className="btn" type="submit" data-attr="login-submit-code" disabled={busy}>
                  Log in
                </button>
                <button
                  className="btn ghost"
                  type="button"
                  data-attr="login-resend-code"
                  disabled={busy}
                  onClick={async () => setResent(await sendCode(sentTo))}
                >
                  Send a new code
                </button>
              </div>
              <p className="small" style={{ marginTop: 16 }}>
                <a
                  href="/login"
                  onClick={(e) => {
                    e.preventDefault();
                    setSentTo(null);
                    setError("");
                  }}
                >
                  Use a different email
                </a>
              </p>
            </form>
          )}
        </div>
        <p className="switch-auth">
          New to DearKarl? <a href="/app">Create your free address</a>
        </p>
      </div>
    </Base>
  );
}
