import React, { useState } from "react";
import style from "./App.module.css";
import { formatKarlAddress } from "./karlAddress";
import { ApiTokens } from "./ApiTokens";
import { BuildNotes } from "./BuildNotes";
import { ServiceStatistics } from "./ServiceStatistics";
import { CopyButton } from "./CopyButton";
import { changeAddressName } from "./server";
import { KARL_ADDRESS_DOMAIN } from "./karlAddress";
import { parseLocalPart } from "../shared/address";
import { gitHubStartUrl, dropboxStartUrl, microsoftStartUrl } from "../shared/api";
import { Storage } from "./Storage";

/** Inline editor for the address, shown in place of the address row's value.
    The prefix stays; the readable part is the user's; the ending is drawn
    again on save, so the new address can't be guessed from the old one. */
function AddressEditor(props: {
  karlEmail: string;
  onSaved: (karlEmail: string) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const parsed = parseLocalPart(props.karlEmail);
  const [name, setName] = useState(parsed?.name ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const result = await changeAddressName(name);
    setSaving(false);
    if ("error" in result) setError(result.error);
    else props.onSaved(result.karlEmail);
  };

  return (
    <form className="address-editor" onSubmit={save}>
      <label htmlFor="address-name" className="visually-hidden">
        Readable part of your address
      </label>
      <div className="address-field">
        <span className="fixed">{parsed?.prefix ?? "claude"}-</span>
        <input
          id="address-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={32}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          required
          size={Math.max(8, name.length + 1)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "address-error address-help" : "address-help"}
        />
        <span className="fixed" title="A new random ending is drawn when you save">
          -<span className="new-hash">••••••</span>@{KARL_ADDRESS_DOMAIN}
        </span>
      </div>
      {error && (
        <p id="address-error" role="alert" className={style.error}>
          {error}
        </p>
      )}
      <p id="address-help" className="small">
        Saving gives you a new address with a new random ending (•••••• above),
        so it stays hard to guess. The current one stops working at once —
        update any forwarding rules that use it.
      </p>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button className="btn btn-sm" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save new address"}
        </button>
        <button
          className="btn ghost btn-sm"
          type="button"
          onClick={props.onCancel}
          disabled={saving}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function Account(props: {
  karlEmail: string;
  userEmail: string;
  /** Just came back from /app/reconnect with fresh Google access. */
  reconnected?: boolean;
  /** Signed up with an address that already had an account. */
  existingAccount?: boolean;
  /** False when Karl cannot save to their storage right now. */
  driveConnected?: boolean;
  /** Where mail is saved (decisions/0016). */
  storage?: "gdrive" | "github" | "dropbox" | "microsoft";
  githubRepo?: string | null;
  githubAvailable?: boolean;
  dropboxAvailable?: boolean;
  microsoftAvailable?: boolean;
  /** Storage changed on this page: reload the session. */
  onStorageChanged?: () => void;
  error?: string;
  /** One-off good news, e.g. after connecting GitHub. */
  notice?: string;
  /** One-off good news, e.g. after connecting Dropbox. */
  dropboxNotice?: string;
  /** One-off good news, e.g. after connecting Microsoft. */
  microsoftNotice?: string;
  busy?: boolean;
  onLogout: () => void;
  onDeleteAccount: () => void;
  onAddressChanged: (karlEmail: string) => void;
}): React.JSX.Element {
  const karlAddress = formatKarlAddress(props.karlEmail);
  const [editingAddress, setEditingAddress] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const github = props.storage === "github";
  const dropbox = props.storage === "dropbox";
  const microsoft = props.storage === "microsoft";
  const place = github ? "repo" : "folder";
  const where = github ? "GitHub" : microsoft ? "OneDrive" : dropbox ? "Dropbox" : "Drive";

  return (
    <div className="card">
      <h1>Your account</h1>
      {props.driveConnected === false && github ? (
        <>
          <p className="status bad">
            <span className="led" aria-hidden="true" />
            Not connected — Karl can't reach your GitHub repo.
          </p>
          {props.githubRepo && (
            <div className="warn" role="alert" style={{ marginTop: 16 }}>
              <p>
                <b>Karl can't save to {props.githubRepo}.</b> Mail you send now
                is not saved. This happens when the DearKarl app is removed
                from GitHub, when the repo is taken out of it, or when the repo
                is made public.
              </p>
              <div className="btn-row" style={{ marginTop: 12 }}>
                <a className="btn" data-attr="account-github-reconnect" href={gitHubStartUrl({ connect: true })}>
                  Connect GitHub again
                </a>
              </div>
            </div>
          )}
        </>
      ) : props.driveConnected === false && dropbox ? (
        <>
          <p className="status bad">
            <span className="led" aria-hidden="true" />
            Not connected — Karl can't reach your Dropbox folder.
          </p>
          <div className="warn" role="alert" style={{ marginTop: 16 }}>
            <p>
              <b>Karl has no access to your Dropbox.</b> Mail you send now is
              not saved. This happens when access is revoked in your Dropbox
              account, or when it expires.
            </p>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <a className="btn" data-attr="account-dropbox-reconnect" href={dropboxStartUrl({ connect: true })}>
                Connect Dropbox again
              </a>
            </div>
          </div>
        </>
      ) : props.driveConnected === false && microsoft ? (
        <>
          <p className="status bad">
            <span className="led" aria-hidden="true" />
            Not connected — Karl can't reach your OneDrive folder.
          </p>
          <div className="warn" role="alert" style={{ marginTop: 16 }}>
            <p>
              <b>Karl has no access to your OneDrive.</b> Mail you send now is
              not saved. This happens when access is revoked in your Microsoft
              account, or when it expires.
            </p>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <a className="btn" data-attr="account-microsoft-reconnect" href={microsoftStartUrl({ connect: true })}>
                Connect Microsoft again
              </a>
            </div>
          </div>
        </>
      ) : props.driveConnected === false ? (
        <>
          <p className="status bad">
            <span className="led" aria-hidden="true" />
            Not connected — Karl can't reach your Drive folder.
          </p>
          <div className="warn" role="alert" style={{ marginTop: 16 }}>
            <p>
              <b>Karl has no access to your Google Drive.</b> Mail you send
              now is not saved. This happens when access is removed in your
              Google account, when it expires, or when the Drive box on
              Google's screen is left unticked.
            </p>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <a className="btn" href="/app/reconnect" data-attr="account-reconnect">
                Reconnect Google Drive
              </a>
            </div>
          </div>
        </>
      ) : (
        <p className="status">
          <span className="led" aria-hidden="true" />
          {github
            ? `Connected — mail is landing in ${props.githubRepo ?? "your repo"}.`
            : dropbox
              ? "Connected — mail is landing in your Dropbox folder."
              : microsoft
                ? "Connected — mail is landing in your OneDrive folder."
                : "Connected — mail is landing in your Drive folder."}
        </p>
      )}

      {props.existingAccount && (
        <p className="notice" role="status" style={{ marginTop: 16 }}>
          <b>You already had an account with this address,</b> so we signed
          you in to it. Your Karl address, and where Karl saves your mail, are
          the same as before.
        </p>
      )}

      {props.reconnected && (
        <p className="notice" role="status" style={{ marginTop: 16 }}>
          <b>Drive access renewed.</b> Karl can save your mail again. Anything
          that failed while access was gone was not saved — send it once more.
        </p>
      )}

      {props.notice && (
        <p className="notice" role="status" style={{ marginTop: 16 }}>
          {props.notice}
        </p>
      )}
      {props.dropboxNotice && (
        <p className="notice" role="status" style={{ marginTop: 16 }}>
          {props.dropboxNotice}
        </p>
      )}
      {props.microsoftNotice && (
        <p className="notice" role="status" style={{ marginTop: 16 }}>
          {props.microsoftNotice}
        </p>
      )}
      {props.error && (
        <p role="alert" className={style.error}>
          {props.error}
        </p>
      )}

      <div className="rows" style={{ marginTop: 24 }}>
        <div className={editingAddress ? "rowitem editing" : "rowitem"}>
          <span className="k">Your address</span>
          {editingAddress ? (
            <AddressEditor
              karlEmail={props.karlEmail}
              onSaved={(login) => {
                props.onAddressChanged(login);
                setEditingAddress(false);
              }}
              onCancel={() => setEditingAddress(false)}
            />
          ) : (
            <span className="v address-value">
              <span className="mono-inline">{karlAddress}</span>
              <CopyButton text={karlAddress} label="Copy address" inline attr="account-copy-address" />
              <button
                className="btn ghost btn-sm"
                type="button"
                data-attr="account-change-address"
                onClick={() => setEditingAddress(true)}
              >
                Change
              </button>
            </span>
          )}
        </div>
        <Storage
          storage={props.storage ?? "gdrive"}
          githubRepo={props.githubRepo ?? null}
          githubAvailable={props.githubAvailable === true}
          dropboxAvailable={props.dropboxAvailable === true}
          microsoftAvailable={props.microsoftAvailable === true}
          onChanged={() => props.onStorageChanged?.()}
        />
        <div className="rowitem">
          <span className="k">Senders allowed to write to you</span>
          <span className="v">{props.userEmail}</span>
        </div>
      </div>

      <BuildNotes />

      <ServiceStatistics />

      <ApiTokens storage={props.storage} />

      <h2>Leaving</h2>
      <div className="danger-zone">
        <div className="rowitem">
          <span>
            <span className="v">Log out</span>
            <br />
            <span className="small">
              Stops this browser session. Your {place} and every file in it stay
              exactly where they are, and stay yours.
            </span>
          </span>
          <button
            className="btn ghost"
            data-attr="account-logout"
            onClick={props.onLogout}
            disabled={props.busy}
          >
            Log out
          </button>
        </div>
        <div className="rowitem">
          <span>
            <span className="v">Delete account</span>
            <br />
            <span className="small">
              {confirmingDelete ? (
                <>
                  <b>This cannot be undone.</b> Your address{" "}
                  <code>{karlAddress}</code> stops working at once, Karl loses
                  access to your {where}, and we delete what we hold about you.
                  {github
                    ? " The repo and every file in it stay yours."
                    : " The dearkarl folder and every file in it stay in your Drive, Dropbox or OneDrive."}
                </>
              ) : (
                <>
                  Gives up your address and removes what we hold about you. Your{" "}
                  {place} and its files stay in your {where}.
                </>
              )}
            </span>
          </span>
          {confirmingDelete ? (
            <span className="btn-row" style={{ marginTop: 0 }}>
              <button
                className="btn ghost"
                onClick={() => setConfirmingDelete(false)}
                disabled={props.busy}
              >
                Cancel
              </button>
              <button
                className="btn"
                data-attr="account-delete-confirm"
                onClick={props.onDeleteAccount}
                disabled={props.busy}
              >
                Yes, delete my account
              </button>
            </span>
          ) : (
            <button
              className="btn ghost"
              data-attr="account-delete"
              onClick={() => setConfirmingDelete(true)}
              disabled={props.busy}
            >
              Delete account
            </button>
          )}
        </div>
      </div>

      <div className="later-note">
        <b>There is no inbox on this page, and there never will be.</b> Reading
        happens in Claude. A web inbox would mean holding your mail to render it
        — the one thing this whole design exists to avoid.
      </div>
    </div>
  );
}

export default Account;
