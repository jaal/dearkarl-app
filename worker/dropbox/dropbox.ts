import type { DropboxAppConfig } from "./app";
import { DropboxAuthError } from "./app";
import {
  type FileContent,
  type MailToSave,
  type Store,
  type StoredFile,
  readTruncated,
} from "../storage/types";

const API = "https://api.dropboxapi.com";
const CONTENT_API = "https://content.dropboxapi.com";

/** The subfolder Karl writes into, inside Dropbox's app folder. */
const FOLDER = "dearkarl";

/** ASCII slug of a subject, the same rule as GitHub (worker/storage/github.ts). */
export function slugify(subject: string): string {
  return (
    subject
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[łŁ]/g, "l")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "no-subject"
  );
}

/** Path inside the app folder: `dearkarl/<stamp>-<slug>.md`. */
export function mailPath(subject: string | undefined, at: Date): string {
  const stamp = at.toISOString().replace(/[:T]/g, "-").slice(0, 19);
  return `${FOLDER}/${stamp}-${slugify(subject ?? "")}.md`;
}

export class DropboxStore implements Store {
  readonly provider = "dropbox" as const;
  readonly #token: string;
  /** The app-folder path (`/dearkarl`), found or created lazily. */
  #root: Promise<string> | null = null;

  constructor(cfg: DropboxAppConfig, token: string) {
    this.#token = token;
  }

  #headers(extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: `Bearer ${this.#token}`, ...extra };
  }

  /** A Dropbox API error, carrying the status so a caller can tell a 409
      ("already there" / "not found") from a real auth failure. */
  #apiError(status: number, body: string, path: string): Error {
    if (status === 401 || status === 403)
      return new DropboxAuthError(`${path}: ${status} ${body}`);
    const e = new Error(`${path}: ${status} ${body}`);
    (e as Error & { status?: number }).status = status;
    return e;
  }

  /** POST the JSON arg endpoint; returns the parsed JSON body. */
  async #api(path: string, body: unknown): Promise<Record<string, unknown>> {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: this.#headers({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw this.#apiError(res.status, text.slice(0, 200), path);
    }
    return (await res.json().catch(() => ({}))) as Record<string, unknown>;
  }

  /** The app folder's path. Created on first use; a 409 conflict means it's
      already there. */
  async #rootFolderId(): Promise<string> {
    this.#root ??= (async () => {
      try {
        await this.#api("/2/files/create_folder_v2", { path: `/${FOLDER}` });
        return `/${FOLDER}`;
      } catch (e) {
        const status = (e as Error & { status?: number }).status;
        // 409 = the folder already exists: that's success, just use it.
        if (e instanceof DropboxAuthError || status !== 409) throw e;
        return `/${FOLDER}`;
      }
    })();
    return this.#root;
  }

  async hasFiles(): Promise<boolean> {
    const root = await this.#rootFolderId();
    try {
      const res = (await this.#api("/2/files/list_folder", {
        path: root,
        recursive: false,
      })) as { entries?: Array<{ [k: string]: unknown }> };
      return (res.entries ?? []).length > 0;
    } catch (e) {
      // A folder that doesn't exist yet (path/not_found) means empty.
      const status = (e as Error & { status?: number }).status;
      if (!(e instanceof DropboxAuthError) && status === 409) return false;
      throw e;
    }
  }

  async save(mail: MailToSave): Promise<void> {
    await this.#rootFolderId();
    const path = mailPath(mail.subject, mail.receivedAt);
    await this.#upload(`/${path}`, mail.markdown);
  }

  async #upload(path: string, payload: string): Promise<void> {
    const res = await fetch(`${CONTENT_API}/2/files/upload`, {
      method: "POST",
      headers: this.#headers({
        "Content-Type": "application/octet-stream",
        "Dropbox-API-Arg": JSON.stringify({ path: `${path}`, mode: "add", autorename: true }),
      }),
      body: payload,
    });
    if (!res.ok) throw this.#apiError(res.status, await res.text().catch(() => ""), "upload");
  }

  async list(): Promise<StoredFile[]> {
    const root = await this.#rootFolderId();
    const res = (await this.#api("/2/files/list_folder", {
      path: root,
      recursive: false,
    })) as { entries?: Array<Record<string, unknown>> };
    return (res.entries ?? [])
      .filter((e) => e[".tag"] === "file")
      .map((e) => {
        const pathDisplay = String(e.path_display ?? e.path_lower ?? "");
        const name = String(e.name ?? pathDisplay.split("/").pop() ?? "");
        return {
          id: pathDisplay,
          name,
          mimeType: "text/markdown",
          size: typeof e.size === "number" ? (e.size as number) : null,
          modifiedTime: e.server_modified ? String(e.server_modified) : null,
        };
      });
  }

  async meta(id: string): Promise<Pick<StoredFile, "id" | "name" | "mimeType">> {
    const res = (await this.#api("/2/files/get_metadata", { path: id })) as {
      path_display?: string;
      name?: string;
    };
    return { id: res.path_display ?? id, name: res.name ?? id, mimeType: "text/markdown" };
  }

  async read(id: string, _mimeType: string): Promise<FileContent> {
    const res = await fetch(`${CONTENT_API}/2/files/download`, {
      method: "POST",
      headers: this.#headers({ "Dropbox-API-Arg": JSON.stringify({ path: id }) }),
    });
    if (!res.ok) throw this.#apiError(res.status, await res.text().catch(() => ""), "download");
    return readTruncated(res);
  }
}

export default DropboxStore;
