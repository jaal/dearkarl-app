import React from "react";
import { Link } from "react-router-dom";
import Base from "./Base";
import Markdown from "./Markdown";
import usePageMeta from "./usePageMeta";
import { SITE, refs } from "./site";

// The ChatGPT twin of /forward-to-claude: the same hosted dearkarl, connected
// to ChatGPT as a custom MCP server instead. Kept as its own page (not a tab on
// the Claude one) so each answers the question people actually type.
//
// Every claim about dearkarl maps to code in this repo: the OAuth server with
// dynamic client registration (worker/mcp/oauth.ts), the login with an emailed
// code on the way to the consent page (src/Login.tsx), the two read-only tools
// (worker/mcp/server.ts), the sender check (worker/api/email.ts). Claims about
// ChatGPT link to OpenAI's help pages and carry a date: they change often.

const PATH = "/forward-to-chatgpt";
const URL = `${SITE.url}${PATH}`;
const TITLE = "Forward emails to ChatGPT: your own address in a minute";
const DESCRIPTION =
  "Get your own secret address, forward any email to it, and ChatGPT reads it as a markdown file through a custom MCP server. Never your mailbox. Free for now.";

const QUESTION = "How do I forward an email to ChatGPT?";
const ANSWER =
  "ChatGPT has no email address you can forward to, so you need one in between. With dearkarl you sign in and get your own secret address; each email you forward to it becomes a markdown file in your Google Drive or a private GitHub repo. Add https://dearkarl.com/mcp to ChatGPT as a custom MCP server, and ChatGPT can list and read what you sent. It never asks for your mailbox.";

const BODY = `## Set it up in four steps

1. **Get your address.** Sign in at [dearkarl.com/app](https://dearkarl.com/app) with Google or GitHub. dearkarl creates one folder in your Google Drive, or writes to one private GitHub repo you pick, and you get an address like \`claude-olek-x7k2m9@in.dearkarl.com\`.
2. **Add dearkarl to ChatGPT.** In ChatGPT on the web, open **Plugins** in the sidebar, press **+** and choose **Add custom MCP server** ([OpenAI's steps](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)). Name it \`DearKarl\`, paste \`https://dearkarl.com/mcp\` as the URL, choose OAuth, and create it.
3. **Allow it.** ChatGPT sends you to dearkarl. Log in with the one-time code we email you, and press **Allow** on the page that asks whether ChatGPT may read your Karl folder. No token to copy.
4. **Ask.** In a chat, type \`@DearKarl\` and ask *"what did I send you?"*. ChatGPT lists the new files and reads the ones you ask about.

Then forward anything: an article on your phone, a receipt, a thread you want a second opinion on.

## Which ChatGPT plans can do this?

**As of December 2026, it worked for us on a free ChatGPT account, on the web.** OpenAI's [help page](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) describes custom MCP servers as a feature of Business, Enterprise and Edu workspaces and says you add them on the web, not in the mobile app. OpenAI changes this often, so if you don't see **Add custom MCP server**, check that page for your plan. In a company workspace, an admin may have to allow it first.

## What can ChatGPT do with your mail?

**Only read it.** ChatGPT gets two tools, \`list_files\` and \`read_file\`, and both are marked read-only. It cannot send mail through dearkarl, delete or change a file, or see anything outside your Karl folder or repo.

Each forwarded email is **one markdown file**. Our server converts the message and writes it straight to your Drive or repo; it holds it in memory for a few seconds on the way and does not write it to a disk of ours. The text is kept; attachments are not.

When ChatGPT reads a file, the text goes to OpenAI, under your agreement with them. That is the same as pasting the email into a chat yourself.

## Who can write to your address?

**Only you.** A message is saved when it comes from the address you signed in with, and the sending server proves it (DMARC or SPF). Mail from anyone else is not saved. That matters more with an AI than with a person: text in an email can try to steer the model that reads it ([prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)), so only mail you forwarded yourself reaches ChatGPT.

## Is forwarding the right tool?

Forwarding is for handing ChatGPT **one email you chose**. It is the wrong tool when you want something else:

| You want ChatGPT to… | Use |
|---|---|
| Search your whole mailbox | A mailbox connector, such as ChatGPT's Gmail plugin |
| Act on every incoming email automatically | An automation, such as Zapier |
| Read the emails you pick, and nothing else | dearkarl |

Using Claude instead? The same address works there: [Forward emails to Claude](/forward-to-claude).

dearkarl is an independent project. It works with ChatGPT, but it is not made, endorsed or run by OpenAI.
`;

const FAQ = [
  {
    q: "Does ChatGPT have its own email address?",
    a: "No. As of December 2026 OpenAI offers no address you can send mail to for ChatGPT to read. Every way of forwarding an email to ChatGPT puts an address somewhere else; with dearkarl it is your own address on in.dearkarl.com.",
  },
  {
    q: "Can I use the same address with Claude and ChatGPT?",
    a: "Yes. The address and the folder are the same; you connect each app separately. Both read the same files, and disconnecting one does not affect the other.",
  },
  {
    q: "Does it work in the ChatGPT phone app?",
    a: "You add the server on the web. OpenAI's help page says custom MCP servers cannot be connected on mobile, so set it up in a browser first.",
  },
  {
    q: "What does it cost?",
    a: "dearkarl's hosted version is free for now, while it is new. What ChatGPT lets you do with custom MCP servers depends on your ChatGPT plan.",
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
    name: "Forward emails to ChatGPT with dearkarl",
    totalTime: "PT2M",
    step: [
      { "@type": "HowToStep", position: 1, name: "Sign in at dearkarl.com and copy your secret address", url: `${SITE.url}/app` },
      { "@type": "HowToStep", position: 2, name: "In ChatGPT, add https://dearkarl.com/mcp as a custom MCP server" },
      { "@type": "HowToStep", position: 3, name: "Log in to dearkarl and allow ChatGPT to read your Karl folder" },
      { "@type": "HowToStep", position: 4, name: "Forward any email to your address and ask @DearKarl what arrived" },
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
      { "@type": "ListItem", position: 2, name: "Forward emails to ChatGPT", item: URL },
    ],
  },
];

export default function ForwardToChatGPT(): React.JSX.Element {
  usePageMeta({ title: `${TITLE} — ${SITE.name}`, description: DESCRIPTION, graph });

  return (
    <Base title={`${TITLE} — ${SITE.name}`} description={DESCRIPTION}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">dearkarl</Link> / Forward emails to ChatGPT
      </nav>
      <article className="doc post">
        <header>
          <h1>Forward emails to ChatGPT</h1>
          <p className="lede">Your own secret address, set up in a minute. ChatGPT reads what you send, and nothing else.</p>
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
          <p>Sign in, copy your address, add one URL to ChatGPT. Free for now.</p>
          <a className="btn" href="/app">
            Create your free address
          </a>
        </aside>
      </article>
    </Base>
  );
}
