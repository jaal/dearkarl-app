import GoogleDrive from "../google/drive";
import type { MailToSave, Store } from "./types";

/** Google Drive rejects these in names; also cap the length. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[/\\\r\n\t]+/g, "-").trim();
  return (cleaned || "message").slice(0, 120);
}

/** The user's `dearkarl` folder in Google Drive, through the `drive.file` scope. */
export class GoogleDriveStore implements Store {
  readonly provider = "gdrive" as const;
  readonly #drive: GoogleDrive;
  #folderId: Promise<string> | null = null;

  constructor(accessToken: string) {
    this.#drive = new GoogleDrive(accessToken);
  }

  /** Looked up (or created) once per instance. */
  folderId(): Promise<string> {
    this.#folderId ??= this.#drive.getRootFolderId();
    return this.#folderId;
  }

  async hasFiles(): Promise<boolean> {
    return this.#drive.hasFiles(await this.folderId());
  }

  async save(mail: MailToSave): Promise<void> {
    const name = safeFileName(mail.subject ?? `${crypto.randomUUID().split("-")[0]}.md`);
    await this.#drive.pushFile(await this.folderId(), name, mail.markdown);
  }

  async list() {
    return this.#drive.listFiles(await this.folderId());
  }

  meta(id: string) {
    return this.#drive.getFileMeta(id);
  }

  read(id: string, mimeType: string) {
    return this.#drive.getFileContent(id, mimeType);
  }
}
