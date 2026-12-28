import type { UserTableRow } from "../db";
import type UsersDB from "../db";
import type GoogleToken from "../google/token";
import { getValidToken } from "../api/utils";
import { readGitHubApp } from "../github/app";
import { getValidDropboxToken } from "../dropbox/token";
import DropboxToken from "../dropbox/token";
import { readDropboxApp } from "../dropbox/app";
import { readMicrosoftApp } from "../microsoft/app";
import { getValidMicrosoftToken } from "../microsoft/token";
import MicrosoftToken from "../microsoft/token";
import { GoogleDriveStore } from "./gdrive";
import { GitHubStore } from "./github";
import { DropboxStore } from "../dropbox/dropbox";
import { MicrosoftStore } from "../microsoft/onedrive";
import type { StorageProvider, Store } from "./types";

export * from "./types";
export { GoogleDriveStore } from "./gdrive";
export { GitHubStore } from "./github";
export { DropboxStore } from "../dropbox/dropbox";
export { MicrosoftStore } from "../microsoft/onedrive";

export function providerOf(user: UserTableRow): StorageProvider {
  if (user.storage === "github") return "github";
  if (user.storage === "dropbox") return "dropbox";
  if (user.storage === "microsoft") return "microsoft";
  return "gdrive";
}

export interface StoreDeps {
  env: unknown;
  google: GoogleToken;
  db: UsersDB;
}

/**
 * The user's destination, or null when Karl has no way to reach it: Google
 * access revoked or lapsed, GitHub not finished connecting (no repo picked),
 * or the App not configured on this deployment. Null means "the user
 * has to connect again", whatever the provider.
 *
 * A GitHub store is built without a call to GitHub; a removed installation
 * shows up as a GitHubAuthError on first use. A Dropbox store is built from a
 * token that getValidDropboxToken either validates or refreshes.
 */
export async function openStore(user: UserTableRow, deps: StoreDeps): Promise<Store | null> {
  if (providerOf(user) === "github") {
    const cfg = readGitHubApp(deps.env);
    if (!cfg || !user.gh_installation_id || !user.gh_repo_id) return null;
    return new GitHubStore(cfg, user.gh_installation_id, user.gh_repo_id);
  }
  if (providerOf(user) === "dropbox") {
    const cfg = readDropboxApp(deps.env);
    if (!cfg) return null;
    const accessToken = await getValidDropboxToken(user, new DropboxToken(cfg), deps.db);
    return accessToken ? new DropboxStore(accessToken) : null;
  }
  if (providerOf(user) === "microsoft") {
    const cfg = readMicrosoftApp(deps.env);
    if (!cfg) return null;
    const accessToken = await getValidMicrosoftToken(user, new MicrosoftToken(cfg), deps.db);
    return accessToken ? new MicrosoftStore(accessToken) : null;
  }
  const accessToken = await getValidToken(user, deps.google, deps.db);
  return accessToken ? new GoogleDriveStore(accessToken) : null;
}

/** Human name of where the mail goes, for messages to the user. */
export function destinationLabel(user: UserTableRow): string {
  if (providerOf(user) === "github")
    return `your GitHub repo ${user.gh_repo ?? ""}`.trim();
  if (providerOf(user) === "dropbox") return "your Dropbox folder dearkarl";
  if (providerOf(user) === "microsoft") return "your OneDrive folder dearkarl";
  return "your Google Drive folder dearkarl";
}
