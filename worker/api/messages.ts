/**
 * User-facing mail copy, as agreed in docs/email-copy-proposal.md.
 *
 * Every mail follows one template: greeting → what happened → what to do →
 * "Karl" → footer. Every placeholder comes from inbound mail anyone can send,
 * so all of them are HTML-escaped before they reach the body.
 *
 * Privacy: mail goes out through Elastic Email, a third party. Nothing from the
 * user's own message — its subject or the Drive filename built from it — is put
 * in these mails, so Elastic never sees what people save.
 */
import { escapeHtml } from "../send-email";
import { APP_URL, SITE_ORIGIN, SUPPORT_EMAIL } from "../../shared/urls";

/** Where the account saves (decisions/0016). Never the repo name: Elastic would see it. */
export type Destination = "gdrive" | "github" | "dropbox" | "microsoft";

const WHERE: Record<Destination, { short: string; folder: string }> = {
  gdrive: { short: "your Google Drive", folder: "the dearkarl folder on your Google Drive" },
  github: { short: "your GitHub repo", folder: "the inbox folder of your GitHub repo" },
  dropbox: { short: "your Dropbox", folder: "the dearkarl folder on your Dropbox" },
  microsoft: { short: "your OneDrive", folder: "the dearkarl folder on your OneDrive" },
};

export interface EmailContent {
  subject: string;
  /** HTML body, ready for Elastic Email. */
  html: string;
}

/** Every link in user mail points at the public site (shared/urls.ts). */
const SITE = SITE_ORIGIN;
const CONTACT = SUPPORT_EMAIL;
/** The app page that renews Karl's Google access (src/Reconnect.tsx). */
const RECONNECT = `${SITE}/app/reconnect`;
/** Mail is English-only; each legal page holds both languages (#pl on top, #en below). */
const PRIVACY_EN = `${SITE}/privacy#en`;
const PRIVACY_PL = `${SITE}/privacy#pl`;
const TERMS_EN = `${SITE}/terms#en`;
const TERMS_PL = `${SITE}/terms#pl`;

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

const link = (url: string, text = url, style = "color:#1a56db") =>
  `<a href="${url}" style="${style}">${text}</a>`;
const mailto = (address: string, style?: string) =>
  link(`mailto:${address}`, address, style);
const p = (...lines: string[]) =>
  `<p style="margin:0 0 16px">${lines.join("<br>\n")}</p>`;

const MUTED_LINK = "color:#666;text-decoration:underline";
const dot = " &nbsp;·&nbsp; ";

/**
 * Footer as a full-width band under the mail: three short lines instead of
 * a column, so it stays out of the way of the message itself.
 */
function footer(whyLine: string): string {
  const lines = [
    [
      `<strong>DearKarl</strong>`,
      link(SITE, "dearkarl.com", MUTED_LINK),
      `Contact: ${mailto(CONTACT, MUTED_LINK)}`,
    ].join(dot),
    [
      `Privacy policy: ${link(PRIVACY_EN, "English", MUTED_LINK)} / ${link(PRIVACY_PL, "Polski", MUTED_LINK)}`,
      `Terms: ${link(TERMS_EN, "English", MUTED_LINK)} / ${link(TERMS_PL, "Polski", MUTED_LINK)}`,
    ].join(dot),
    [
      "Technologie 21 Aleksander Jaworski",
      "Pionerska 7/2, 53-213 Wrocław, Poland",
      "VAT ID (NIP): 6912215667, registered in CEIDG",
    ].join(dot),
    whyLine,
  ];
  return `<tr><td style="background:#f6f6f6;border-top:1px solid #e3e3e3;padding:16px 24px;color:#666;font-size:12px;line-height:1.6">${lines.join("<br>\n")}</td></tr>`;
}

const ACCOUNT_WHY = "You got this because you have a DearKarl account.";

/**
 * Mail layout: a full-width table (tables survive Gmail/Outlook, divs with
 * max-width don't), the message text in a readable column, and the footer —
 * always the last argument — as a band across the whole width.
 */
const body = (...blocks: string[]) => {
  const foot = blocks.pop() ?? "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;${FONT}">
<tr><td style="padding:24px 24px 8px;color:#1f1f1f;font-size:15px;line-height:1.5"><div style="max-width:600px">
${blocks.join("\n")}
</div></td></tr>
${foot}
</table>`;
};

// ---------------------------------------------------------------- 1. Saved

export function savedEmail(dest: Destination = "gdrive"): EmailContent {
  const w = WHERE[dest];
  return {
    subject: `Saved to ${w.short}`,
    html: body(
      p("Hi,"),
      p(`I saved your email to ${w.folder}.`),
      p("Karl"),
      footer("You get this after every saved email."),
    ),
  };
}

// ------------------------------------------------- 1a. First email saved

/**
 * The first save is the moment the product works, so it gets its own mail.
 * What to do next depends on whether Claude can read the folder yet.
 */
export function firstSavedEmail(v: { claudeConnected: boolean; dest?: Destination }): EmailContent {
  const next = v.claudeConnected
    ? [
        p("Now ask Claude about it. For example:"),
        `<p style="margin:0 0 16px;padding:12px 16px;background:#f6f6f6;border-radius:6px">“What's in my latest DearKarl email?”</p>`,
      ]
    : [
        p(
          "One step left: connect DearKarl to Claude, so Claude can read what you save.",
          `You can do it on ${link(APP_URL, "My account")}. It takes a minute.`,
        ),
      ];
  return {
    subject: "Congratulations, your first email is saved",
    html: body(
      p("Hi,"),
      p(
        "Congratulations, you saved your first email with DearKarl!",
        `It's in ${WHERE[v.dest ?? "gdrive"].folder}.`,
      ),
      ...next,
      p("Karl"),
      footer("You get this once, after your first saved email."),
    ),
  };
}

/** Which confirmation a successful save gets. */
export function savedConfirmation(v: {
  first: boolean;
  claudeConnected: boolean;
  dest?: Destination;
}): EmailContent {
  return v.first
    ? firstSavedEmail({ claudeConnected: v.claudeConnected, dest: v.dest })
    : savedEmail(v.dest);
}

// ------------------------------------------------- 2. Sender not recognised

export function unknownSenderEmail(v: { from: string }): EmailContent {
  const from = escapeHtml(v.from);
  return {
    subject: "I don't know this address yet",
    html: body(
      p("Hi,"),
      p(
        `I got your email, but ${from} isn't linked to a DearKarl account, so I didn't save anything.`,
      ),
      p(
        "If you already have an account, send from the address you signed up with.",
        `If not, you can create one at ${link(SITE)}.`,
      ),
      p("Karl"),
      footer(
        `You got this because an email from ${from} was sent to a DearKarl address.`,
      ),
    ),
  };
}

// ------------------------------------------------ 3. Wrong DearKarl address

export function wrongAddressEmail(v: {
  to: string;
  karlAddress: string;
}): EmailContent {
  const to = escapeHtml(v.to);
  const karl = escapeHtml(v.karlAddress);
  return {
    subject: "That isn't your DearKarl address",
    html: body(
      p("Hi,"),
      p(
        `You sent an email to ${to}, which isn't your DearKarl address, so I didn't save anything.`,
      ),
      p(`Your address is ${karl}. Send the email there and I'll save it.`),
      p("Karl"),
      footer(ACCOUNT_WHY),
    ),
  };
}

// ---------------------------------------------------------- 4. Sign in again

export function signInAgainEmail(dest: Destination = "gdrive"): EmailContent {
  if (dest === "github")
    return {
      subject: "Please reconnect GitHub to DearKarl",
      html: body(
        p("Hi,"),
        p(
          "I couldn't save your email because I can no longer write to your GitHub repo. Nothing was saved.",
          "This happens when the DearKarl app is removed from GitHub, or the repo is taken out of it.",
        ),
        p(`Connect GitHub again on ${link(APP_URL, "My account")}.`, "Then send the email once more."),
        p("Karl"),
        footer(ACCOUNT_WHY),
      ),
    };
  if (dest === "dropbox")
    return {
      subject: "Please reconnect Dropbox to DearKarl",
      html: body(
        p("Hi,"),
        p(
          "I couldn't save your email because I can no longer write to your Dropbox. Nothing was saved.",
          "This happens when you remove DearKarl's access from your Dropbox account, or when it expires.",
        ),
        p(`Connect Dropbox again on ${link(APP_URL, "My account")}.`, "Then send the email once more."),
        p("Karl"),
        footer(ACCOUNT_WHY),
      ),
    };
  if (dest === "microsoft")
    return {
      subject: "Please reconnect Microsoft to DearKarl",
      html: body(
        p("Hi,"),
        p(
          "I couldn't save your email because I can no longer write to your OneDrive. Nothing was saved.",
          "This happens when you remove DearKarl's access from your Microsoft account, or when it expires.",
        ),
        p(`Connect Microsoft again on ${link(APP_URL, "My account")}.`, "Then send the email once more."),
        p("Karl"),
        footer(ACCOUNT_WHY),
      ),
    };
  return {
    subject: "Please sign in to DearKarl again",
    html: body(
      p("Hi,"),
      p(
        `I couldn't save your email because my access to your Google Drive has expired. Nothing was saved.`,
      ),
      p(
        `Reconnect your Google Drive here: ${link(RECONNECT)}`,
        "Then send the email once more.",
      ),
      p("Karl"),
      footer(ACCOUNT_WHY),
    ),
  };
}

// ----------------------------------------------------------- 5. Could not save

export function couldNotSaveEmail(dest: Destination = "gdrive"): EmailContent {
  if (dest === "github")
    return {
      subject: "I couldn't save your email",
      html: body(
        p("Hi,"),
        p("I couldn't save your email to your GitHub repo. Nothing was saved."),
        p(
          "GitHub may be having trouble right now. Send the email again in a while.",
          `If it keeps happening, write to ${mailto(CONTACT)}.`,
        ),
        p("Karl"),
        footer(ACCOUNT_WHY),
      ),
    };
  if (dest === "dropbox")
    return {
      subject: "I couldn't save your email",
      html: body(
        p("Hi,"),
        p("I couldn't save your email to your Dropbox. Nothing was saved."),
        p(
          "Dropbox may be having trouble right now. Send the email again in a while.",
          `If it keeps happening, write to ${mailto(CONTACT)}.`,
        ),
        p("Karl"),
        footer(ACCOUNT_WHY),
      ),
    };
  if (dest === "microsoft")
    return {
      subject: "I couldn't save your email",
      html: body(
        p("Hi,"),
        p("I couldn't save your email to your OneDrive. Nothing was saved."),
        p(
          "OneDrive may be having trouble right now. Send the email again in a while.",
          `If it keeps happening, write to ${mailto(CONTACT)}.`,
        ),
        p("Karl"),
        footer(ACCOUNT_WHY),
      ),
    };
  return {
    subject: "I couldn't save your email",
    html: body(
      p("Hi,"),
      p("I couldn't save your email to your Google Drive. Nothing was saved."),
      p(
        "This usually means the drive is full. Free up some space and send the email again.",
        `If it keeps happening, write to ${mailto(CONTACT)}.`,
      ),
      p("Karl"),
      footer(ACCOUNT_WHY),
    ),
  };
}

// --------------------------------------------------- 5a. Repo is public

/** decisions/0016: Karl writes only to private repos, checked on every save. */
export function repoPublicEmail(): EmailContent {
  return {
    subject: "I didn't save your email: your repo is public",
    html: body(
      p("Hi,"),
      p(
        "I didn't save your email, because the GitHub repo I save to is now public.",
        "Anything I put there would be visible to everyone. Nothing was saved.",
      ),
      p(
        `Make the repo private again, or pick a private one on ${link(APP_URL, "My account")}.`,
        "Then send the email once more.",
      ),
      p("Karl"),
      footer(ACCOUNT_WHY),
    ),
  };
}

// ------------------------------------------------------- 7. Account created

/**
 * No Karl address in here: it is the one thing that should not leak, and it
 * changes whenever the user renames it. The account page always shows the
 * current one.
 */
export function welcomeEmail(v: {
  userEmail: string;
  buildNotes: boolean;
  dest?: Destination;
}): EmailContent {
  const user = escapeHtml(v.userEmail);
  // Only those who left the box unticked hear about it, once, as a pointer to
  // the switch. No yes-button in mail: consent is given on the account page.
  const buildNotesLine = v.buildNotes
    ? []
    : [
        p(
          `If you'd like occasional build notes about what changes in DearKarl, you can turn them on in ${link(APP_URL, "My account")}.`,
        ),
      ];
  return {
    subject: "Your DearKarl account is ready",
    html: body(
      p("Hi,"),
      p("Your DearKarl account is ready."),
      p(
        `Your Karl address is on ${link(APP_URL, "My account")}. It's always the current one there, also after you change it.`,
      ),
      p(
        `Send or forward any email to that address from ${user}, and I'll save it to ${WHERE[v.dest ?? "gdrive"].folder}.`,
        "Your AI can then read it from there.",
      ),
      ...buildNotesLine,
      p(`Questions? Write to ${mailto(CONTACT)}.`),
      p("Karl"),
      footer("You got this because you created a DearKarl account."),
    ),
  };
}

// ------------------------------------------------------------ Operator mails

// ------------------------------------------------------- 6. Sign-in code

export function loginCodeEmail(v: { code: string; minutes: number }): EmailContent {
  const code = escapeHtml(v.code);
  return {
    subject: `Your DearKarl sign-in code: ${code}`,
    html: body(
      p("Hi,"),
      p("Here is your code to log in to DearKarl:"),
      `<p style="margin:0 0 16px;font-size:28px;letter-spacing:6px;font-weight:600">${code}</p>`,
      p(
        `It works once, for ${v.minutes} minutes.`,
        "If you didn't ask for it, ignore this email; nobody can log in without the code.",
      ),
      p("Karl"),
      footer(ACCOUNT_WHY),
    ),
  };
}

export const DIAG_PREFIX = "[DearKarl]";

export const diagAuthRejectedSubject = `${DIAG_PREFIX} Rejected: sender authentication failed`;
/** Tells the operator someone signed up; the address is in the subject for filters. */
export const newAccountSubject = (email: string) => `${DIAG_PREFIX} New account: ${email}`;

export const diagNoVerdictSubject = `${DIAG_PREFIX} Rejected: no Cloudflare authentication verdict`;

/** `[DearKarl] Error: <first line of the message>`, kept short for filters. */
export function diagErrorSubject(message: string): string {
  const first = (message.split(/\r?\n/)[0] ?? "").trim().slice(0, 120);
  return `${DIAG_PREFIX} Error: ${first || "unknown"}`;
}
