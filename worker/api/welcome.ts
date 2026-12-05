import sendEmail, { readElasticCredentials, sendDiagnosticEmail } from "../send-email";
import type { NewAccount } from "./login";
import { newAccountSubject, welcomeEmail } from "./messages";

/**
 * After sign-up: the welcome mail to the user, and a short note to the
 * operator (DIAGNOSTIC_EMAIL, else hi@dearkarl.com). Never throws — a failed
 * mail must not undo or delay an account that already exists.
 */
export async function notifyNewAccount(
  env: Pick<Env, "ELASTIC_SECRET"> & { DIAGNOSTIC_EMAIL?: string },
  account: NewAccount,
): Promise<void> {
  const creds = readElasticCredentials(env.ELASTIC_SECRET);
  if (!creds) {
    console.error("ELASTIC_SECRET is missing or malformed");
    return;
  }
  const mail = welcomeEmail({
    userEmail: account.email,
    buildNotes: account.buildNotes,
    dest: account.dest,
  });
  try {
    await sendEmail(creds, { to: account.email, subject: mail.subject, text: mail.html });
  } catch (e: any) {
    // Elastic's reply can echo the recipient; log only the status.
    console.error("welcome mail failed:", (e?.message ?? "").match(/\d{3}/)?.[0] ?? "no status");
  }
  await sendDiagnosticEmail(
    creds,
    newAccountSubject(account.email),
    // The Karl address stays out of mail; it is in the users table.
    `New DearKarl account: ${account.email} · Build notes (marketing): ${account.buildNotes ? "yes" : "no"} · ${new Date().toISOString()}`,
    env.DIAGNOSTIC_EMAIL,
  );
}
