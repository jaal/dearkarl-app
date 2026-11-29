import React from "react";
import { Link } from "react-router-dom";
import Base from "./Base";
import Markdown from "./Markdown";
import usePageMeta from "./usePageMeta";
import { SITE, refs } from "./site";

// The product page for the one question dearkarl exists to answer: "how do I
// forward an email to Claude?". The blog post /blog/forward-emails-to-claude
// surveys every option, fairly; this page is about the hosted dearkarl only,
// so a reader (or an answer engine) who already picked forwarding gets the
// steps, the limits and the sign-up in one place.
//
// Every claim here maps to code in this repo: sign-in and the drive.file
// scope (worker/google), the sender check (worker/api/senderCheck.ts, email.ts),
// the file per email (email.ts), the two read-only tools (worker/mcp/server.ts),
// the connect line and connector URL (src/claudeCodeLine.ts, src/ApiTokens.tsx).

const PATH = "/forward-to-claude";
const URL = `${SITE.url}${PATH}`;
const TITLE = "Forward emails to Claude: your own address in a minute";
const DESCRIPTION =
  "Get your own secret address, forward any email to it, and Claude reads it as a markdown file. Claude Code or the Claude apps. Never your mailbox. Free for now.";

const QUESTION = "How do I forward an email to Claude?";
const ANSWER =
  "Claude has no email address of its own, so you need one in between. With dearkarl you sign in with Google and get your own secret address. Each email you forward to it becomes a markdown file in a folder dearkarl creates in your Google Drive. Connect Claude Code with one line, or add dearkarl as a custom connector in the Claude apps, and Claude reads what you sent. It never asks for your mailbox.";

const BODY = `## Set it up in three steps

1. **Sign in with Google** at [dearkarl.com/app](https://dearkarl.com/app). dearkarl creates one folder in your Google Drive. The only Drive permission it asks for is Google's [\`drive.file\`](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) scope: it can see the files it created and nothing else in your Drive. It never asks for Gmail.
2. **Copy your address.** It looks like \`claude-olek-x7k2m9@in.dearkarl.com\`: your name plus a random part, so nobody can guess it.
3. **Connect Claude.** In **Claude Code**, paste the \`claude mcp add\` line from your account page; it carries a personal token you can revoke there. In the **Claude apps** (claude.ai, Desktop, mobile), go to Settings → Connectors → [Add custom connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), paste \`https://dearkarl.com/mcp\` and sign in with Google.

Then forward anything: an article on your phone, a receipt, a thread you want a second opinion on. Ask Claude *"what did I send you?"* and it lists the new files.

## What happens to a forwarded email?

It becomes **one markdown file**, named after the subject, in your dearkarl folder in Drive. Our server receives the message, converts the HTML to markdown, and writes it straight to your Drive. It holds the message in memory for a few seconds on the way and does not write it to a disk of ours. The text is kept; attachments are not.

Claude gets two tools and both only read: \`list_files\` and \`read_file\`. Claude cannot send mail through dearkarl, delete a file, or see anything outside that one folder.

## Who can write to your address?

**Only you.** A message is saved when it comes from the Google address you signed in with, and the sending server proves it. Cloudflare checks the message's DMARC or SPF result on arrival, and dearkarl accepts only that check, not what the \`From:\` line claims. Mail from anyone else is not saved, and the sender gets at most one short note saying the address is not theirs to write to.

That is the point of the design. Text in an email can try to steer an AI that reads it ([prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)), so only mail you forwarded yourself reaches Claude.

## Is forwarding the right tool?

Forwarding is for handing Claude **one email you chose**. It is the wrong tool when you want something else:

| You want Claude to… | Use |
|---|---|
| Search your whole mailbox, draft and send | The [Gmail connector](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors) |
| Have an address other people can write to | An agent inbox, such as [AgentMail](https://docs.agentmail.to) |
| Act on every incoming email automatically | An automation, such as Zapier |
| Read the emails you pick, and nothing else | dearkarl |

All five options, with what each one can see, are in [Can you forward emails to Claude?](/blog/forward-emails-to-claude). The connector and forwarding side by side are in [Gmail connector or forwarding](/blog/email-connectors-vs-dearkarl).

## Prefer to run it yourself?

The [self-hosted version](${SITE.selfHost}) is open source (MIT). It runs on your own Cloudflare domain and writes to a private GitHub repo you own, with no server of ours in the path. Setup takes about fifteen minutes with Claude Code.

dearkarl is an independent project. It works with Claude, but it is not made, endorsed or run by Anthropic.
`;

const FAQ = [
  {
    q: "Does Claude have its own email address?",
    a: "No. As of November 2026 Anthropic offers no address you can send mail to. Every way of forwarding an email to Claude puts an address somewhere else; with dearkarl it is your own address on in.dearkarl.com.",
  },
  {
    q: "Can I forward from Outlook, Apple Mail or a work account?",
    a: "Not to the hosted version yet: it saves mail only from the Google address you signed in with. If you need another sender, the self-hosted version takes an allowlist of any addresses you choose.",
  },
  {
    q: "Does dearkarl read or keep my email?",
    a: "It converts each message to a text file and writes it to your Google Drive, holding it in memory for a few seconds on the way. It does not keep a copy on its own servers, and it never asks for access to your mailbox.",
  },
  {
    q: "What does it cost?",
    a: "The hosted version is free for now, while it is new. The self-hosted version is free and open source; you pay only for your own domain, about $10 a year.",
  },
];

const graph = [
  {
    "@type": "WebPage",
    "@id": `${URL}#page`,
    url: URL,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: SITE.lang,
    isPartOf: { "@id": refs.site },
    about: { "@id": `${SITE.url}/#app` },
    mainEntity: {
      "@type": "Question",
      name: QUESTION,
      acceptedAnswer: { "@type": "Answer", text: ANSWER },
    },
  },
  {
    "@type": "HowTo",
    "@id": `${URL}#howto`,
    name: "Forward emails to Claude with dearkarl",
    totalTime: "PT1M",
    step: [
      { "@type": "HowToStep", position: 1, name: "Sign in with Google", url: `${SITE.url}/app` },
      { "@type": "HowToStep", position: 2, name: "Copy your secret dearkarl address" },
      {
        "@type": "HowToStep",
        position: 3,
        name: "Connect Claude Code with the claude mcp add line, or add https://dearkarl.com/mcp as a custom connector",
      },
      { "@type": "HowToStep", position: 4, name: "Forward any email to your address" },
    ],
  },
  {
    "@type": "FAQPage",
    "@id": `${URL}#faq`,
    mainEntity: FAQ.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  },
  {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE.name, item: SITE.url },
      { "@type": "ListItem", position: 2, name: "Forward emails to Claude", item: URL },
    ],
  },
];

export default function ForwardToClaude(): React.JSX.Element {
  usePageMeta({ title: `${TITLE} — ${SITE.name}`, description: DESCRIPTION, graph });

  return (
    <Base title={`${TITLE} — ${SITE.name}`} description={DESCRIPTION}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">dearkarl</Link> / Forward emails to Claude
      </nav>
      <article className="doc post">
        <header>
          <h1>Forward emails to Claude</h1>
          <p className="lede">Your own secret address, set up in a minute. Claude reads what you send, and nothing else.</p>
        </header>

        <section className="answer" aria-label="Short answer">
          <p className="q">{QUESTION}</p>
          <p>{ANSWER}</p>
        </section>

        <div className="btnrow">
          <a className="btn" href="/app">
            Create your free address
          </a>
        </div>

        <Markdown>{BODY}</Markdown>

        <section className="faq-block">
          <h2 id="questions">Questions</h2>
          {FAQ.map((f) => (
            <React.Fragment key={f.q}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </React.Fragment>
          ))}
        </section>

        <aside className="post-cta">
          <h2>Get your address</h2>
          <p>Sign in with Google, copy your address, paste one line into Claude Code. Free for now.</p>
          <a className="btn" href="/app">
            Create your free address
          </a>
          <p className="cta-note">
            Or <a href={SITE.selfHost}>self-host it from GitHub</a>.
          </p>
        </aside>
      </article>
    </Base>
  );
}
