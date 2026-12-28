import React, { useEffect, useState } from "react";
import style from "./App.module.css";
import { ApiPaths, dropboxStartUrl, gitHubStartUrl, microsoftStartUrl } from "../shared/api";
import { listGitHubRepos, pickGitHubRepo, switchToDrive } from "./server";

/**
 * Where Karl saves (decisions/0016): the Drive folder, one private GitHub
 * repo, or the dearkarl folder in a Dropbox app folder. Says in plain words
 * which one holds the mail (NN 2.3), lets a GitHub user pick the repo, and
 * switches between the connected ones.
 */
export function Storage(props: {
  storage: "gdrive" | "github" | "dropbox" | "microsoft";
  githubRepo: string | null;
  githubAvailable: boolean;
  dropboxAvailable: boolean;
  microsoftAvailable: boolean;
  onChanged: () => void;
}): React.JSX.Element {
  const [repos, setRepos] = useState<Array<{ id: number; full_name: string }> | null>(null);
  const [picked, setPicked] = useState<number | "">("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const needsRepo = props.storage === "github" && !props.githubRepo;

  useEffect(() => {
    if (!needsRepo) return;
    listGitHubRepos().then((r) => setRepos(r ?? []));
  }, [needsRepo]);

  const pick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (picked === "") return;
    setBusy(true);
    setError("");
    const name = await pickGitHubRepo(picked);
    setBusy(false);
    if (name) props.onChanged();
    else setError("That repo can't be used. Pick a private repo the DearKarl app can reach.");
  };

  const toDrive = async () => {
    setBusy(true);
    setError("");
    const r = await switchToDrive();
    setBusy(false);
    if (r === "ok") props.onChanged();
    else if (r === "google") window.location.assign("/app/reconnect");
    else setError("Could not switch to Google Drive. Please try again.");
  };

  const folderLabel =
    props.storage === "github"
      ? "Your GitHub repo"
      : props.storage === "dropbox"
        ? "Your Dropbox folder"
        : props.storage === "microsoft"
          ? "Your OneDrive folder"
          : "Your Drive folder";

  return (
    <>
      <div className="rowitem">
        <span className="k">{folderLabel}</span>
        <span className="v">
          {props.storage === "github" ? (
            props.githubRepo ? (
              <a href={ApiPaths.driveFolder} target="_blank" rel="noopener">
                {props.githubRepo} ↗
              </a>
            ) : (
              "None picked yet"
            )
          ) : props.storage === "dropbox" ? (
            <span className="mono-inline">dearkarl</span>
          ) : props.storage === "microsoft" ? (
            <span className="mono-inline">dearkarl</span>
          ) : (
            <a href={ApiPaths.driveFolder} target="_blank" rel="noopener">
              Open in Drive ↗
            </a>
          )}
        </span>
      </div>

      {needsRepo && (
        <div className="warn" role="status" style={{ marginTop: 16 }}>
          {repos === null ? (
            <p>Looking up your repos…</p>
          ) : repos.length === 0 ? (
            <>
              <p>
                <b>Karl has no private repo to save to.</b> Mail you send now is
                not saved. Give the DearKarl app a private repo on GitHub (Karl
                won't write to a public one, where everyone could read your
                mail).
              </p>
              <div className="btn-row" style={{ marginTop: 12 }}>
                <a className="btn" data-attr="storage-github-choose-repo" href={gitHubStartUrl({ connect: true })}>
                  Choose a repo on GitHub
                </a>
              </div>
            </>
          ) : (
            <form onSubmit={pick}>
              <p>
                <b>Pick the repo Karl saves to.</b> Each email becomes a file in
                its <code>inbox</code> folder. Only private repos are listed.
              </p>
              <label htmlFor="repo-pick" className="visually-hidden">
                Repo
              </label>
              <select
                id="repo-pick"
                value={picked}
                onChange={(e) => setPicked(e.target.value ? Number(e.target.value) : "")}
                required
              >
                <option value="">Choose a repo…</option>
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name}
                  </option>
                ))}
              </select>
              <div className="btn-row" style={{ marginTop: 12 }}>
                <button className="btn btn-sm" type="submit" data-attr="storage-github-save-repo" disabled={busy || picked === ""}>
                  {busy ? "Saving…" : "Save to this repo"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className={style.error}>
          {error}
        </p>
      )}

      {props.storage !== "github" && props.githubAvailable && (
        <div className="rowitem">
          <span>
            <span className="v">Save to GitHub instead</span>
            <br />
            <span className="small">
              Karl saves into one private repo you pick, and nothing else on
              your GitHub. Files already in Drive or Dropbox stay there.
            </span>
          </span>
          <a className="btn ghost" data-attr="storage-github-connect" href={gitHubStartUrl({ connect: true })}>
            Connect GitHub
          </a>
        </div>
      )}
      {props.storage !== "dropbox" && props.dropboxAvailable && (
        <div className="rowitem">
          <span>
            <span className="v">Save to Dropbox instead</span>
            <br />
            <span className="small">
              Karl saves into a dearkarl folder in your Dropbox, and nothing
              else there. Files already in Drive or GitHub stay where they are.
            </span>
          </span>
          <a className="btn ghost" data-attr="storage-dropbox-connect" href={dropboxStartUrl({ connect: true })}>
            Connect Dropbox
          </a>
        </div>
      )}
      {props.storage !== "microsoft" && props.microsoftAvailable && (
        <div className="rowitem">
          <span>
            <span className="v">Save to Microsoft instead</span>
            <br />
            <span className="small">
              Karl saves into a dearkarl folder in your OneDrive app folder,
              and nothing else there. Files already in Drive, GitHub or Dropbox
              stay where they are.
            </span>
          </span>
          <a className="btn ghost" data-attr="storage-microsoft-connect" href={microsoftStartUrl({ connect: true })}>
            Connect Microsoft
          </a>
        </div>
      )}
      {props.storage === "github" && (
        <div className="rowitem">
          <span>
            <span className="v">Save to Google Drive instead</span>
            <br />
            <span className="small">
              Karl saves into a dearkarl folder in your Drive. Files already in
              the repo stay there.
            </span>
          </span>
          <button className="btn ghost" data-attr="storage-use-drive" onClick={toDrive} disabled={busy}>
            Use Google Drive
          </button>
        </div>
      )}
    </>
  );
}
