import React from "react";
import { Link } from "react-router-dom";
import Base from "./Base";
import Markdown from "./Markdown";
import usePageMeta from "./usePageMeta";
import { SITE, refs } from "./site";

// The Codex twin of /forward-to-claude and /forward-to-chatgpt: the same
// hosted dearkarl, connected to OpenAI's Codex as a remote MCP server. Its own
// page because "how do I forward emails to Codex?" is a question people type,
// and answer engines sent it to agent-inbox products for want of a direct page
// (aeo-watch run 2026-12-19).
//
// dearkarl claims map to code in this repo: personal access tokens sent as
// "Authorization: Bearer" (src/ApiTokens.tsx, worker/mcp), the two read-only
// tools (worker/mcp/server.ts), the sender check (worker/api/email.ts).
// Codex claims come from OpenAI's MCP page and carry a date: config keys
// url and bearer_token_env_var, and the config file shared by the Codex CLI,
// the IDE extension and the ChatGPT desktop app.

const PATH = "/forward-to-codex";
const URL = `${SITE.url}${PATH}`;
const TITLE = "Forward emails to Codex: your own address, read over MCP";
const DESCRIPTION =
  "Get your own secret address, forward any email to it, and OpenAI Codex reads it as a markdown file through dearkarl's MCP server. Never your mailbox. Free for now.";

const QUESTION = "How do I forward an email to Codex?";
const ANSWER =
  "Codex has no email address you can forward to, so you need one in between. With dearkarl you sign in and get your own secret address; each email you forward to it becomes a markdown file in your Google Drive or a private GitHub repo. Add https://dearkarl.com/mcp to Codex as an MCP server with your dearkarl token, and Codex can list and read what you sent. It never asks for your mailbox.";

const CONFIG = `[mcp_servers.dearkarl]
url = "https://dearkarl.com/mcp"
bearer_token_env_var = "DEARKARL_TOKEN"`;

const BODY = `## Set it up in four steps

1. **Get your address.** Sign in at [dearkarl.com/app](https://dearkarl.com/app) with Google or GitHub. You get an address like \`claude-olek-x7k2m9@in.dearkarl.com\`, and each email you forward becomes a file in one folder in your Google Drive, or in one private GitHub repo you pick.
2. **Make a token.** On your account page, under **Personal access tokens**, generate a token and copy it. It is shown once; you can revoke it there at any time.
3. **Add dearkarl to Codex.** Put the token in your shell profile as \`export DEARKARL_TOKEN=...\`, then add this to \`~/.codex/config.toml\`:

   \`\`\`toml
${CONFIG.split("\n").map((l) => "   " + l).join("\n")}
   \`\`\`

   Codex sends the token as \`Authorization: Bearer\` ([OpenAI's MCP page](https://learn.chatgpt.com/docs/extend/mcp)). Run \`codex mcp list\` to check that \`dearkarl\` is there.
4. **Ask.** Start Codex and ask *"what did I forward to dearkarl?"*. It calls \`list_files\`, then reads the files you ask about.

Then forward anything: a bug report from a customer, a spec someone mailed you, a stack trace from an alert.

## Does it work in the Codex IDE extension and app?

**As of December 2026, OpenAI says the Codex CLI, the IDE extension and the ChatGPT desktop app share one configuration**, so the same \`config.toml\` entry serves all three. The ChatGPT website does not read that file: there, add dearkarl as a custom MCP server instead, as in [Forward emails to ChatGPT](/forward-to-chatgpt). OpenAI changes this often; check [its MCP page](https://learn.chatgpt.com/docs/extend/mcp) if a step looks different.

## What can Codex do with your mail?

**Only read it.** Codex gets two tools, \`list_files\` and \`read_file\`, and both are marked read-only. It cannot send mail through dearkarl, delete or change a file, or see anything outside your Karl folder or repo.

Each forwarded email is **one markdown file**. Our server converts the message and writes it straight to your Drive or repo; it holds it in memory for a few seconds on the way and does not write it to a disk of ours. The text is kept; attachments are not.

When Codex reads a file, the text goes to OpenAI, under your agreement with them, the same as pasting the email into Codex yourself.

## Who can write to your address?

**Only you.** A message is saved when it comes from the address you signed in with, and the sending server proves it (DMARC or SPF). Mail from anyone else is not saved. That matters for a coding agent: text in an email can try to steer the model that reads it ([prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)), and Codex can run commands in your repo. Only mail you forwarded yourself reaches it.

## Is forwarding the right tool?

Forwarding is for handing Codex **one email you chose**. It is the wrong tool when you want something else:

| You want Codex to… | Use |
|---|---|
| Have an address other people can write to | An agent inbox, such as [AgentMail](https://docs.agentmail.to) |
| Search your whole mailbox | A mailbox connector or MCP server with access to it |
| Read the emails you pick, and nothing else | dearkarl |

Using another agent? The same address works in [Claude](/forward-to-claude), [ChatGPT](/forward-to-chatgpt) and [Cursor](/forward-to-cursor).

dearkarl is an independent project. It works with Codex, but it is not made, endorsed or run by OpenAI.
`;

const FAQ = [
  {
    q: "Does Codex have its own email address?",
    a: "No. As of December 2026 OpenAI offers no address you can send mail to for Codex to read. Every way of forwarding an email to Codex puts an address somewhere else; with dearkarl it is your own address on in.dearkarl.com.",
  },
  {
    q: "Can I use the same address with Claude Code and Codex?",
    a: "Yes. The address and the folder are the same; each tool connects with its own token, and revoking one does not affect the other.",
  },
  {
    q: "Can I paste the token into config.toml instead of an environment variable?",
    a: "Keep it in the environment. config.toml often ends up in dotfile repos, and a token there reads your forwarded mail. If one leaks, revoke it on your account page and make a new one.",
  },
  {
    q: "What does it cost?",
    a: "dearkarl's hosted version is free for now, while it is new. Codex itself is billed by OpenAI under your plan.",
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
    name: "Forward emails to Codex with dearkarl",
    totalTime: "PT3M",
    step: [
      { "@type": "HowToStep", position: 1, name: "Sign in at dearkarl.com and copy your secret address", url: `${SITE.url}/app` },
      { "@type": "HowToStep", position: 2, name: "Generate a personal access token on your dearkarl account page" },
      { "@type": "HowToStep", position: 3, name: "Add https://dearkarl.com/mcp to ~/.codex/config.toml with bearer_token_env_var" },
      { "@type": "HowToStep", position: 4, name: "Forward any email to your address and ask Codex what arrived" },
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
      { "@type": "ListItem", position: 2, name: "Forward emails to Codex", item: URL },
    ],
  },
];

export default function ForwardToCodex(): React.JSX.Element {
  usePageMeta({ title: `${TITLE} — ${SITE.name}`, description: DESCRIPTION, graph });

  return (
    <Base title={`${TITLE} — ${SITE.name}`} description={DESCRIPTION}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">dearkarl</Link> / Forward emails to Codex
      </nav>
      <article className="doc post">
        <header>
          <h1>Forward emails to Codex</h1>
          <p className="lede">Your own secret address, read by Codex over MCP. It sees what you send, and nothing else.</p>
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
          <p>Sign in, make a token, add three lines to Codex. Free for now.</p>
          <a className="btn" href="/app">
            Create your free address
          </a>
        </aside>
      </article>
    </Base>
  );
}
