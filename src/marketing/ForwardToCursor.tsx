import React from "react";
import { Link } from "react-router-dom";
import Base from "./Base";
import Markdown from "./Markdown";
import usePageMeta from "./usePageMeta";
import { SITE, refs } from "./site";

// The Cursor twin of /forward-to-codex: the same hosted dearkarl, connected to
// Cursor's agent as a remote MCP server. Its own page because "how do I
// forward emails to Cursor?" is a question people type, and answer engines
// sent it to agent-inbox products for want of a direct page (aeo-watch run
// 2026-12-19).
//
// dearkarl claims map to code in this repo: personal access tokens sent as
// "Authorization: Bearer" (src/ApiTokens.tsx, worker/mcp), the two read-only
// tools (worker/mcp/server.ts), the sender check (worker/api/email.ts).
// Cursor claims (mcp.json with url and headers, the global file in ~/.cursor)
// carry a date: Cursor changes its MCP settings often.

const PATH = "/forward-to-cursor";
const URL = `${SITE.url}${PATH}`;
const TITLE = "Forward emails to Cursor: your own address, read over MCP";
const DESCRIPTION =
  "Get your own secret address, forward any email to it, and Cursor's agent reads it as a markdown file through dearkarl's MCP server. Never your mailbox. Free for now.";

const QUESTION = "How do I forward an email to Cursor?";
const ANSWER =
  "Cursor has no email address you can forward to, so you need one in between. With dearkarl you sign in and get your own secret address; each email you forward to it becomes a markdown file in your Google Drive or a private GitHub repo. Add https://dearkarl.com/mcp to Cursor's mcp.json with your dearkarl token, and Cursor's agent can list and read what you sent. It never asks for your mailbox.";

const CONFIG = `{
  "mcpServers": {
    "dearkarl": {
      "url": "https://dearkarl.com/mcp",
      "headers": { "Authorization": "Bearer YOUR_DEARKARL_TOKEN" }
    }
  }
}`;

const BODY = `## Set it up in four steps

1. **Get your address.** Sign in at [dearkarl.com/app](https://dearkarl.com/app) with Google or GitHub. You get an address like \`claude-olek-x7k2m9@in.dearkarl.com\`, and each email you forward becomes a file in one folder in your Google Drive, or in one private GitHub repo you pick.
2. **Make a token.** On your account page, under **Personal access tokens**, generate a token and copy it. It is shown once; you can revoke it there at any time.
3. **Add dearkarl to Cursor.** Open \`~/.cursor/mcp.json\` (the global file, so the token stays out of your projects) and add:

   \`\`\`json
${CONFIG.split("\n").map((l) => "   " + l).join("\n")}
   \`\`\`

   Replace \`YOUR_DEARKARL_TOKEN\` with your token. In Cursor's settings, under MCP, \`dearkarl\` should show two tools.
4. **Ask.** In Cursor's agent chat, ask *"what did I forward to dearkarl?"*. It calls \`list_files\`, then reads the files you ask about.

Then forward anything: a bug report from a customer, a spec someone mailed you, a stack trace from an alert.

## Why the global file?

A project's \`.cursor/mcp.json\` is easy to commit by accident, and a token there reads your forwarded mail. Keep dearkarl in \`~/.cursor/mcp.json\`. If a token leaks, revoke it on your account page and make a new one.

## What can Cursor do with your mail?

**Only read it.** Cursor gets two tools, \`list_files\` and \`read_file\`, and both are marked read-only. It cannot send mail through dearkarl, delete or change a file, or see anything outside your Karl folder or repo.

Each forwarded email is **one markdown file**. Our server converts the message and writes it straight to your Drive or repo; it holds it in memory for a few seconds on the way and does not write it to a disk of ours. The text is kept; attachments are not.

When Cursor reads a file, the text goes to the model you use in Cursor, the same as pasting the email into the chat yourself.

## Who can write to your address?

**Only you.** A message is saved when it comes from the address you signed in with, and the sending server proves it (DMARC or SPF). Mail from anyone else is not saved. That matters for a coding agent: text in an email can try to steer the model that reads it ([prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)), and Cursor's agent can edit files and run commands. Only mail you forwarded yourself reaches it.

## Is forwarding the right tool?

Forwarding is for handing Cursor **one email you chose**. It is the wrong tool when you want something else:

| You want Cursor to… | Use |
|---|---|
| Have an address other people can write to | An agent inbox, such as [AgentMail](https://docs.agentmail.to) |
| Search your whole mailbox | A mailbox connector or MCP server with access to it |
| Read the emails you pick, and nothing else | dearkarl |

Using another agent? The same address works in [Claude](/forward-to-claude), [ChatGPT](/forward-to-chatgpt) and [Codex](/forward-to-codex).

dearkarl is an independent project. It works with Cursor, but it is not made, endorsed or run by Anysphere.
`;

const FAQ = [
  {
    q: "Does Cursor have its own email address?",
    a: "No. As of December 2026 Cursor offers no address you can send mail to for its agent to read. Every way of forwarding an email to Cursor puts an address somewhere else; with dearkarl it is your own address on in.dearkarl.com.",
  },
  {
    q: "Can I use the same address with Claude Code and Cursor?",
    a: "Yes. The address and the folder are the same; each tool connects with its own token, and revoking one does not affect the other.",
  },
  {
    q: "Does it work in Cursor's Ask mode?",
    a: "Cursor's agent is what calls MCP tools. If dearkarl's tools don't show up in a chat, switch that chat to Agent.",
  },
  {
    q: "What does it cost?",
    a: "dearkarl's hosted version is free for now, while it is new. Cursor itself is billed by Cursor under your plan.",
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
    name: "Forward emails to Cursor with dearkarl",
    totalTime: "PT3M",
    step: [
      { "@type": "HowToStep", position: 1, name: "Sign in at dearkarl.com and copy your secret address", url: `${SITE.url}/app` },
      { "@type": "HowToStep", position: 2, name: "Generate a personal access token on your dearkarl account page" },
      { "@type": "HowToStep", position: 3, name: "Add https://dearkarl.com/mcp to ~/.cursor/mcp.json with an Authorization header" },
      { "@type": "HowToStep", position: 4, name: "Forward any email to your address and ask Cursor's agent what arrived" },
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
      { "@type": "ListItem", position: 2, name: "Forward emails to Cursor", item: URL },
    ],
  },
];

export default function ForwardToCursor(): React.JSX.Element {
  usePageMeta({ title: `${TITLE} — ${SITE.name}`, description: DESCRIPTION, graph });

  return (
    <Base title={`${TITLE} — ${SITE.name}`} description={DESCRIPTION}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">dearkarl</Link> / Forward emails to Cursor
      </nav>
      <article className="doc post">
        <header>
          <h1>Forward emails to Cursor</h1>
          <p className="lede">Your own secret address, read by Cursor's agent over MCP. It sees what you send, and nothing else.</p>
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
          <p>Sign in, make a token, add one block to Cursor. Free for now.</p>
          <a className="btn" href="/app">
            Create your free address
          </a>
        </aside>
      </article>
    </Base>
  );
}
