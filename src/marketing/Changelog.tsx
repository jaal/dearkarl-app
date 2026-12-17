import React from "react";
import { Link } from "react-router-dom";
import Base from "./Base";
import usePageMeta from "./usePageMeta";
import { SITE, refs } from "./site";

// What changed in the hosted service, newest first. One entry per release
// that a user would notice; the Terms and privacy notice keep their own dates.
// Versions: a new minor for a new capability, a patch for a fix or hardening.
type Entry = { version: string; date: string; label: string; title: string; items: React.ReactNode[] };

export const ENTRIES: Entry[] = [
  {
    version: "1.3.0",
    date: "2026-12-17",
    label: "17 December 2026",
    title: "Read your mail in ChatGPT too",
    items: [
      <>
        <b>ChatGPT can connect.</b> Add <code>https://dearkarl.com/mcp</code> in ChatGPT as a custom MCP server,
        log in to dearkarl and click Allow. ChatGPT gets the same two read-only tools as Claude. Step by step:{" "}
        <Link to="/forward-to-chatgpt">Forward emails to ChatGPT</Link>.
      </>,
      <>
        <b>One address for both.</b> Claude and ChatGPT read the same folder; you connect each one separately,
        and your account page now shows both.
      </>,
    ],
  },
  {
    version: "1.2.3",
    date: "2026-12-08",
    label: "8 December 2026",
    title: "GitHub saves only to your own account",
    items: [
      <>
        <b>Fixed: a collaborator could pick someone else's repo.</b> If you were a collaborator on a repo of
        another GitHub account that had installed the DearKarl App, signing up with GitHub could attach your
        DearKarl account to that installation and let you pick one of its private repos. Now we only use an
        installation on your own GitHub account; otherwise we send you to install the App there.
      </>,
      <>
        <b>What it touched:</b> one account, on 7 December, attached to an installation of our own. One test
        mail was saved into that repo and nothing was read from it. The account has been detached and its
        owner told.
      </>,
      <>
        <b>Installations on a GitHub organisation</b> aren't accepted for now; install the App on your
        personal account.
      </>,
    ],
  },
  {
    version: "1.2.2",
    date: "2026-12-06",
    label: "6 December 2026",
    title: "Ask Claude what's new since last time",
    items: [
      <>
        <b><code>list_files</code> takes an optional <code>since</code>.</b> Give it a time, such as the newest
        file Claude saw last session, and it lists only what arrived from then on. Nothing is marked as read on
        our side: Claude, or your own hook, keeps track of where it stopped.
      </>,
      <>
        <b>Nothing gets lost at the edges.</b> A file saved at exactly that time is listed again, and so is any
        file without a known time; Claude skips the ones it has already read.
      </>,
    ],
  },
  {
    version: "1.2.1",
    date: "2026-12-06",
    label: "6 December 2026",
    title: "Hidden text stays out of your files",
    items: [
      <>
        <b>Text you can't see is dropped.</b> When Karl turns a mail into markdown, he now leaves out anything
        your mail client never shows you: hidden elements, and text made invisible with styles such as{" "}
        <code>display:none</code> or a zero font size. Hidden text is the easiest place to tuck instructions
        for the AI that reads the file.
      </>,
      <>
        <b>Invisible characters are removed</b> from the text and the subject: zero-width characters,
        direction overrides, and Unicode tag characters, which can spell out whole hidden sentences. Emoji
        and right-to-left text are not affected.
      </>,
      <>
        <b>Not caught yet:</b> white text on a white background, and text hidden through a stylesheet in the
        mail rather than on the element itself. Whatever reaches the file is still only text for Claude to
        read: the tools can't send, change or delete anything.
      </>,
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-05",
    label: "5 December 2026",
    title: "Turn off service statistics",
    items: [
      <>
        <b>One checkbox on your account page.</b> Tick <em>Don't send service statistics about my account</em>{" "}
        and our server stops telling PostHog the steps of your account, such as a mail saved or Claude reading
        your folder. We also ask PostHog to delete the events already sent. Untick it to start them again.
      </>,
      <>
        <b>Updated <Link to="/privacy">privacy notice</Link>.</b> §9 and §11 now say how to object with the
        switch; writing to <a href={`mailto:${SITE.contact}`}>{SITE.contact}</a> still works too.
      </>,
    ],
  },
  {
    version: "1.1.0",
    date: "2026-12-05",
    label: "5 December 2026",
    title: "Sign in with GitHub, and save to a private repo",
    items: [
      <>
        <b>Sign in with GitHub.</b> We use your GitHub account's primary, verified email address. The same
        address reaches the same account, whether you sign in with Google or GitHub.
      </>,
      <>
        <b>A private GitHub repo as your destination.</b> Karl writes each forwarded message as a markdown file
        into <code>inbox/</code> of one private repository you pick, and Claude reads it from there. Public
        repositories are refused, and Karl checks before every write.
      </>,
      <>
        <b>Narrow access.</b> The DearKarl GitHub App sees only the repositories you pick when you install it,
        and asks only for their contents and metadata, plus your email address to sign you in. We keep no GitHub tokens.
      </>,
      <>
        <b>Switch any time.</b> Move between Google Drive and GitHub on your account page. Files already saved
        stay where they are.
      </>,
      <>
        <b>New <Link to="/terms">Terms</Link> and <Link to="/privacy">privacy notice</Link>.</b> They no longer
        name one storage provider; the privacy notice lists the providers and our access at each (§9). For
        accounts made before 5 December, the new Terms apply from 19 December 2026.
      </>,
    ],
  },
  {
    version: "1.0.0",
    date: "2026-11-28",
    label: "28 November 2026",
    title: "dearkarl opens",
    items: [
      <>
        <b>Sign in with Google</b> and get your own secret address at <code>in.dearkarl.com</code>.
      </>,
      <>
        <b>Forward any email to it.</b> Karl turns it into markdown in a <code>dearkarl</code> folder in your
        Google Drive. Our access covers only the files our app creates (<code>drive.file</code>).
      </>,
      <>
        <b>Only your own mail gets in.</b> Karl accepts a message only when it verifiably comes from your
        account's address (DMARC or SPF).
      </>,
      <>
        <b>Claude reads it.</b> Claude Code through our MCP server and your personal token, and Claude's apps
        through a connector.
      </>,
      <>
        <b>Your account, your call.</b> Sign in with a code sent by email, and delete your account from the
        account page at any time.
      </>,
      <>
        <b>Free.</b> The self-hosted version stays free and open source (MIT).
      </>,
    ],
  },
];

export default function Changelog(): React.JSX.Element {
  const description = "What changed in dearkarl, newest first.";
  const graph = [
    {
      "@type": "WebPage",
      "@id": `${SITE.url}/changelog#page`,
      name: `Changelog — ${SITE.name}`,
      url: `${SITE.url}/changelog`,
      description,
      publisher: { "@id": refs.org },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE.name, item: SITE.url },
        { "@type": "ListItem", position: 2, name: "Changelog", item: `${SITE.url}/changelog` },
      ],
    },
  ];

  usePageMeta({ title: `Changelog — ${SITE.name}`, description, graph });

  return (
    <Base title={`Changelog — ${SITE.name}`} description={description}>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">dearkarl</Link> / <span aria-current="page">Changelog</span>
      </nav>
      <h1>Changelog</h1>
      <p className="lede">{description}</p>
      <ol className="postlist">
        {ENTRIES.map((e) => (
          <li key={e.version} id={`v${e.version}`}>
            <article>
              <h2>{e.title}</h2>
              <p className="meta">
                <span>v{e.version}</span>
                <time dateTime={e.date}>{e.label}</time>
              </p>
              <ul className="changes">
                {e.items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </article>
          </li>
        ))}
      </ol>
    </Base>
  );
}
