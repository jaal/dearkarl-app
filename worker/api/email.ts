import { formatAddress } from "../../shared/address";
import PostalMime from "postal-mime";
import UsersDB, { claimUnknownSenderNotice } from "../db";
import sendEmail, {
  ElasticEmailCredentials,
  sendDiagnosticEmail,
} from "../send-email";
import {
  EmailContent,
  couldNotSaveEmail,
  repoPublicEmail,
  diagAuthRejectedSubject,
  diagNoVerdictSubject,
  savedConfirmation,
  signInAgainEmail,
  unknownSenderEmail,
  wrongAddressEmail,
} from "./messages";
import GoogleToken from "../google/token";
import { StoreRefusedError, isStoreAuthError, openStore, providerOf } from "../storage";
import { htmlToMarkdown, stripInvisible } from "../../shared/html-to-md";
import { cloudflareVerdict, explicitlyFailed, provenSenders } from "./senderCheck";
import { Analytics, ErrorClass, noAnalytics, sizeBucket } from "../analytics";
import type { StorageProvider } from "../storage";

export async function emailHandler(
  env: Env,
  message: ForwardableEmailMessage,
  creds: ElasticEmailCredentials,
  analytics: Analytics = noAnalytics,
) {
  const parser = new PostalMime();
  const rawEmail = new Response(message.raw as unknown as BodyInit);
  const email = await parser.parse(await rawEmail.arrayBuffer());

  const size_bucket = sizeBucket(message.rawSize);
  const diagnosticTo = (env as { DIAGNOSTIC_EMAIL?: string }).DIAGNOSTIC_EMAIL;
  const send = (to: string, content: EmailContent) =>
    sendEmail(creds, { to, subject: content.subject, text: content.html });

  // Only Cloudflare's own verdict counts (senderCheck.ts). No verdict at all
  // means Cloudflare's format changed or the mail did not come through Email
  // Routing: save nothing, and tell the operator, since every user's mail
  // would stop the same way.
  const verdict = cloudflareVerdict(email.headers);
  if (!verdict) {
    await sendDiagnosticEmail(creds, diagNoVerdictSubject, `rawSize=${message.rawSize}`, diagnosticTo);
    return;
  }
  if (explicitlyFailed(verdict)) {
    analytics.anonymous("mail_received", { outcome: "sender_rejected", size_bucket });
    await sendDiagnosticEmail(creds, diagAuthRejectedSubject, `rawSize=${message.rawSize}`, diagnosticTo);
    return;
  }

  const senders = provenSenders(verdict, email.from?.address, message.from);
  const db = new UsersDB(env.DB);
  let user = null;
  for (const s of senders) {
    user = await db.getUser(s.address);
    if (user) break;
  }
  if (!user) {
    analytics.anonymous("mail_received", { outcome: "sender_rejected", size_bucket });
    // Reply only to an address SPF vouched for: an unproven envelope may be
    // someone else's address typed in by a forger, who'd make Karl spam them.
    const replyTo = senders.find((s) => s.via === "envelope")?.address;
    if (replyTo && (await claimUnknownSenderNotice(env.DB, replyTo, Date.now()))) {
      await send(replyTo, unknownSenderEmail({ from: replyTo }));
    }
    return;
  }

  // Match on the envelope recipient, not the To header: with auto-forwarding
  // (e.g. a Gmail filter) the To header still names the original recipient.
  const toAddress = message.to.toLowerCase();
  const emailToLogin = toAddress.split("@")[0];
  if (!emailToLogin || user.login !== emailToLogin) {
    await send(
      user.email,
      wrongAddressEmail({
        to: toAddress,
        karlAddress: formatAddress(user.login ?? ""),
      }),
    );
    return;
  }

  const dest = providerOf(user);
  const store = await openStore(user, {
    env,
    google: new GoogleToken(env.GOOGLE_CLIENT_SECRET),
    db,
  });
  if (store === null) {
    analytics.account(user.email, "mail_received", {
      outcome: "failed",
      size_bucket,
      error_class: mailErrorClass(dest, "no_token"),
    });
    await send(user.email, signInAgainEmail(dest));
    return;
  }

  // An empty destination before this save means this is the first one. No
  // field records it: emptying the folder by hand just earns the mail again.
  let first = false;
  try {
    first = !(await store.hasFiles().catch(() => true));
    await store.save({
      subject: email.subject === undefined ? undefined : stripInvisible(email.subject),
      markdown: email.html ? htmlToMarkdown(email.html) : stripInvisible(email.text ?? "NONE"),
      receivedAt: new Date(),
    });
  } catch (e: unknown) {
    analytics.account(user.email, "mail_received", {
      outcome: "failed",
      size_bucket,
      error_class: mailErrorClass(dest, isStoreAuthError(e) ? "auth" : "other"),
    });
    // Only an actual authorization failure should tell the user to log in
    // again — otherwise the advice is wrong and sends them in a loop.
    await send(
      user.email,
      e instanceof StoreRefusedError
        ? repoPublicEmail()
        : isStoreAuthError(e)
          ? signInAgainEmail(dest)
          : couldNotSaveEmail(dest),
    );
    return;
  }
  analytics.account(user.email, "mail_received", { outcome: "saved", size_bucket });
  // Outside the try: the file is already in Drive, so a failed confirmation
  // must not turn into "I couldn't save your email".
  // Loaded lazily: the OAuth library imports cloudflare:workers, which the
  // node test runner (and dev/stub.ts, which imports this file) cannot load.
  const claudeConnected = first
    ? await import("../mcp/oauth")
        .then((m) => m.hasClaudeConnection(env, user.email))
        .catch(() => false)
    : false;
  await send(user.email, savedConfirmation({ first, claudeConnected, dest }));
}

/**
 * error_class for a failed save. ERROR_CLASSES is closed (decisions/0014) and
 * names Google failures only, so a GitHub or Dropbox failure is "unknown"
 * until 0014 adds a class for them. Never derived from the error's message.
 */
export function mailErrorClass(
  dest: StorageProvider,
  failure: "no_token" | "auth" | "other",
): ErrorClass {
  if (dest !== "gdrive") return "unknown";
  if (failure === "no_token") return "google_auth";
  return failure === "auth" ? "drive_auth" : "drive_error";
}

export default emailHandler;
