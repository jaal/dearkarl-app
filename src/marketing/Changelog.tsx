import React from "react";
import { Link } from "react-router-dom";
import Base from "./Base";
import usePageMeta from "./usePageMeta";
import { SITE, refs } from "./site";

// What changed in the hosted service, newest first. One entry per release
// that a user would notice; the Terms and privacy notice keep their own dates.
type Entry = { date: string; label: string; title: string; items: React.ReactNode[] };

const ENTRIES: Entry[] = [
  {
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
          <li key={e.date} id={e.date}>
            <article>
              <h2>{e.title}</h2>
              <p className="meta">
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
