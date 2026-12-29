/**
 * The shared file-name rule for every provider that writes mail as
 * `<folder>/<stamp>-<slug>.md` (GitHub's `inbox/`, Dropbox's `dearkarl/`, and
 * Microsoft OneDrive's `dearkarl/`). Extracted so the three providers can't
 * drift apart (microsoft phase 2).
 */

/** ASCII slug of a subject: the MVP1 rule, kept identical across providers. */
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

/** `<folder>/<stamp>-<slug>.md`; the stamp (to the second) is the save time. */
export function mailPath(folder: string, subject: string | undefined, at: Date): string {
  const stamp = at.toISOString().replace(/[:T]/g, "-").slice(0, 19);
  return `${folder}/${stamp}-${slugify(subject ?? "")}.md`;
}
