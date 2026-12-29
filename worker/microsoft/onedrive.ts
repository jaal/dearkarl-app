import { MicrosoftAuthError } from "./app";
import {
  type FileContent,
  type MailToSave,
  type Store,
  type StoredFile,
  readTruncated,
} from "../storage/types";
import { mailPath } from "../storage/path";

const GRAPH = "https://graph.microsoft.com/v1.0";

/** The subfolder Karl writes into, inside the app's OneDrive app folder. */
const FOLDER = "dearkarl";

/** The app folder root (a special drive). `:`-addressed, Graph's item-path syntax. */
const APPEROOT = `${GRAPH}/me/drive/special/approot`;

/**
 * The user's `dearkarl` folder in the OneDrive app folder, through the
 * `Files.ReadWrite.AppFolder` scope (phase 2). Mirrors DropboxStore.
 */
export class MicrosoftStore implements Store {
  readonly provider = "microsoft" as const;
  readonly #token: string;
  /** The `dearkarl` folder id, found or created lazily. */
  #folderId: Promise<string> | null = null;

  constructor(token: string) {
    this.#token = token;
  }

  #headers(extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: `Bearer ${this.#token}`, ...extra };
  }

  /** A Graph error, carrying the status so a caller can tell a 409/"already
      there" from a real auth failure. */
  #apiError(status: number, body: string, path: string): Error {
    if (status === 401 || status === 403)
      return new MicrosoftAuthError(`${path}: ${status} ${body}`);
    const e = new Error(`${path}: ${status} ${body}`);
    (e as Error & { status?: number }).status = status;
    return e;
  }

  /** The `dearkarl` folder's id. Created on first use; a 409 conflict means
      it's already there. */
  async #rootFolderId(): Promise<string> {
    this.#folderId ??= (async () => {
      const res = await fetch(`${APPEROOT}/children`, {
        method: "POST",
        headers: this.#headers({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          name: FOLDER,
          folder: {},
          "@microsoft.graph.conflictBehavior": "fail",
        }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        if (data.id) return data.id;
        throw this.#apiError(res.status, "no id in create", "create folder");
      }
      if (res.status === 409) {
        // Already there: find it.
        const found = await this.#folderByPath();
        if (found) return found;
      }
      throw this.#apiError(res.status, await res.text().catch(() => ""), "create folder");
    })();
    return this.#folderId;
  }

  /** The `dearkarl` folder id by path, or null. */
  async #folderByPath(): Promise<string | null> {
    const res = await fetch(`${APPEROOT}:/${FOLDER}`, {
      method: "GET",
      headers: this.#headers(),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return data.id ?? null;
  }

  #url(path: string) {
    // `/dearkarl/<name>.md` → `${APPEROOT}:/dearkarl:/<name>.md:`
    return `${APPEROOT}:/${path}:`;
  }

  /** The folder's children, or [] when it's not there yet. */
  async #children(): Promise<Array<Record<string, unknown>>> {
    await this.#rootFolderId();
    const res = await fetch(
      `${APPEROOT}:/${FOLDER}:/children?$select=id,name,size,lastModifiedDateTime,file`,
      { headers: this.#headers() },
    );
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { value?: Array<Record<string, unknown>> };
    return data.value ?? [];
  }

  async hasFiles(): Promise<boolean> {
    const children = await this.#children();
    return children.some((c) => c.file !== undefined);
  }

  async save(mail: MailToSave): Promise<void> {
    // The `dearkarl` folder must exist before we put a file inside it; on a
    // brand-new account it isn't there yet, so create it first (mirrors
    // DropboxStore.save).
    await this.#rootFolderId();
    const path = mailPath(FOLDER, mail.subject, mail.receivedAt);
    const res = await fetch(this.#url(path), {
      method: "PUT",
      headers: this.#headers({ "Content-Type": "text/markdown" }),
      body: mail.markdown,
    });
    if (!res.ok) throw this.#apiError(res.status, await res.text().catch(() => ""), "save");
  }

  async list(): Promise<StoredFile[]> {
    const children = await this.#children();
    return children
      .filter((c) => c.file !== undefined)
      .map((c) => ({
        id: String(c.id ?? ""),
        name: String(c.name ?? ""),
        mimeType: "text/markdown",
        size: typeof c.size === "number" ? (c.size as number) : null,
        modifiedTime: c.lastModifiedDateTime ? String(c.lastModifiedDateTime) : null,
      }));
  }

  async meta(id: string): Promise<Pick<StoredFile, "id" | "name" | "mimeType">> {
    const res = await fetch(`${APPEROOT}:/${FOLDER}:/${encodeURIComponent(id)}`, {
      method: "GET",
      headers: this.#headers(),
    });
    if (!res.ok) throw this.#apiError(res.status, await res.text().catch(() => ""), "meta");
    const data = (await res.json().catch(() => ({}))) as { id?: string; name?: string };
    return { id: data.id ?? id, name: data.name ?? id, mimeType: "text/markdown" };
  }

  async read(id: string, _mimeType: string): Promise<FileContent> {
    const res = await fetch(`${APPEROOT}:/${FOLDER}:/${encodeURIComponent(id)}:/content`, {
      method: "GET",
      headers: this.#headers(),
    });
    if (!res.ok) throw this.#apiError(res.status, await res.text().catch(() => ""), "read");
    return readTruncated(res);
  }
}

export default MicrosoftStore;
