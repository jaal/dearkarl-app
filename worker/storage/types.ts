/**
 * Where Karl keeps a user's mail: their own storage, never ours (NN 2.1).
 * One account has one destination (decisions/0016). Every path that saves or
 * reads mail goes through this interface, so the branch on the provider lives
 * in `openStore` and nowhere else.
 */

export type StorageProvider = "gdrive" | "github" | "dropbox" | "microsoft";

export const STORAGE_PROVIDERS: readonly StorageProvider[] = [
  "gdrive",
  "github",
  "dropbox",
  "microsoft",
];

export function isStorageProvider(v: unknown): v is StorageProvider {
  return typeof v === "string" && (STORAGE_PROVIDERS as readonly string[]).includes(v);
}

export interface StoredFile {
  /** Opaque to callers: a Drive file id, or a path in the repo. */
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string | null;
}

export interface MailToSave {
  subject: string | undefined;
  markdown: string;
  receivedAt: Date;
}

export interface FileContent {
  content: string;
  truncated: boolean;
}

export interface Store {
  readonly provider: StorageProvider;
  /** True when the destination already holds at least one file. */
  hasFiles(): Promise<boolean>;
  save(mail: MailToSave): Promise<void>;
  list(): Promise<StoredFile[]>;
  meta(id: string): Promise<Pick<StoredFile, "id" | "name" | "mimeType">>;
  read(id: string, mimeType: string): Promise<FileContent>;
}

/** Cap for file contents read via MCP (bytes), before decoding. */
export const MAX_CONTENT_BYTES = 256 * 1024;

/**
 * The provider refused our credential: the user has to reconnect. Each
 * provider's own error (DriveAuthError, GitHubAuthError) ends in "AuthError";
 * matching on the name keeps this true for module mocks in tests too.
 */
export class StoreAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreAuthError";
  }
}

export function isStoreAuthError(e: unknown): boolean {
  return e instanceof Error && /AuthError$/.test(e.name);
}

/**
 * A destination we refuse to write to, even though we could: a repo that is
 * public (decisions/0016). Not an auth problem — reconnecting won't fix it.
 */
export class StoreRefusedError extends Error {
  constructor(
    readonly reason: "repo_public",
    message: string,
  ) {
    super(message);
    this.name = "StoreRefusedError";
  }
}

/** Slices to MAX_CONTENT_BYTES before decoding, so a huge file can't blow up memory. */
export async function readTruncated(res: Response): Promise<FileContent> {
  const buf = await res.arrayBuffer();
  const truncated = buf.byteLength > MAX_CONTENT_BYTES;
  const bytes = new Uint8Array(buf).slice(0, MAX_CONTENT_BYTES);
  const content =
    new TextDecoder().decode(bytes) + (truncated ? "\n…[truncated at 256KB]…" : "");
  return { content, truncated };
}
