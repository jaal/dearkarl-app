import { renderToString } from "react-dom/server";
import { Routes, StaticRouter } from "react-router-dom";
import { AppProvider } from "./context/AppContext.tsx";
import Consent from "./Consent.tsx";
import { marketingRoutes, prerenderTargets } from "./marketing/routes.tsx";
import { collectPageMeta, headTags, type PageMeta } from "./marketing/usePageMeta.ts";
import { publishedPosts, postUrl, isoDate } from "./marketing/posts.ts";
import { SITE } from "./marketing/site.ts";

// Build-time only: scripts/prerender.mjs imports the bundle of this file and
// writes one static HTML file per marketing page, so the page's text, title
// and structured data are in the HTML a crawler fetches, not only in what
// JavaScript draws later. The account app (/app, /login) is not rendered
// here; it stays a client-only shell.
//
// The tree mirrors src/index.tsx minus the app routes. For a marketing path
// both resolve to the same element, which is what hydration needs.

export function render(path: string): { html: string; head: string } {
  let meta: PageMeta | null = null;
  collectPageMeta((m) => {
    meta = m;
  });
  try {
    const html = renderToString(
      <AppProvider>
        <StaticRouter location={path}>
          <Routes>{marketingRoutes}</Routes>
          <Consent />
        </StaticRouter>
      </AppProvider>,
    );
    if (!meta) throw new Error(`prerender: ${path} rendered without usePageMeta`);
    const target = prerenderTargets().find((t) => t.path === path);
    return { html, head: headTags(meta, target ? target.canonical : null) };
  } finally {
    collectPageMeta(null);
  }
}

export { prerenderTargets };

// The three plain files crawlers and answer engines ask for by name. Built
// from the same post list the blog renders, so they cannot drift from it.
// Ported from dearkarl.com's Astro pages (llms.txt.ts, sitemap.xml.ts,
// public/robots.txt).

export function sitemapXml(): string {
  const pages = ["/", "/forward-to-claude", "/forward-to-chatgpt", "/forward-to-codex", "/forward-to-cursor", "/blog", "/privacy", "/terms"];
  const urls = [
    ...pages.map((p) => `  <url><loc>${SITE.url}${p}</loc></url>`),
    ...publishedPosts().map(
      (p) => `  <url><loc>${SITE.url}${postUrl(p)}</loc><lastmod>${isoDate(p.updated)}</lastmod></url>`,
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
}

export function llmsTxt(): string {
  const posts = publishedPosts()
    .map((p) => `- [${p.title}](${SITE.url}${postUrl(p)}): ${p.answer}`)
    .join("\n");
  return `# ${SITE.name}

> ${SITE.description}

Key facts:
- Works with Claude Code, the Claude apps, ChatGPT, Codex and Cursor, or any MCP client. Each forwarded email becomes one markdown file; the AI reads new ones through the dearkarl MCP server.
- Hosted version: sign in with Google at ${SITE.url}/app and you get your own address; mail lands in a folder dearkarl creates in your Google Drive. Free for now. Connect Claude Code with one \`claude mcp add\` line, or add ${SITE.url}/mcp as a custom connector in the Claude apps or as a custom MCP server in ChatGPT. Codex and Cursor connect to the same URL with a personal access token from the account page. Only mail from the Google address you signed in with is saved.
- Self-hosted version: free, open source (MIT), runs on your own Cloudflare account. Source: ${SITE.selfHost}
- Claude plugin (MCP connector and skill): ${SITE.plugin}
- It never asks for access to your mailbox; it only sees what you forward. Only mail from senders you allow gets through.
- dearkarl.com runs PostHog analytics (EU), served first-party, only after the visitor says yes.

## Pages

- [Home](${SITE.url}/): what it is, how it works, questions
- [Forward emails to Claude](${SITE.url}/forward-to-claude): the hosted version step by step, who can write to your address, what Claude can do with what you send
- [Forward emails to ChatGPT](${SITE.url}/forward-to-chatgpt): the same, connected to ChatGPT as a custom MCP server
- [Forward emails to Codex](${SITE.url}/forward-to-codex): the same, connected to OpenAI Codex (CLI, IDE extension, desktop app) with a token in config.toml
- [Forward emails to Cursor](${SITE.url}/forward-to-cursor): the same, connected to Cursor's agent with a token in mcp.json
- [Blog](${SITE.url}/blog): how-tos and comparisons
- [Privacy notice](${SITE.url}/privacy): what is collected and who runs the site, in Polish and English
- [Terms of Service](${SITE.url}/terms): the binding Polish Regulamin and its English translation

## Blog posts

${posts || "- (none yet)"}
`;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** /blog/rss.xml, linked from the blog index. */
export function rssXml(): string {
  const items = publishedPosts().map((p) => {
    const url = `${SITE.url}${postUrl(p)}`;
    return `    <item>
      <title>${esc(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(p.published + "T00:00:00Z").toUTCString()}</pubDate>
      <description>${esc(p.answer)}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${esc(SITE.name)} blog</title>
    <link>${SITE.url}/blog</link>
    <description>${esc(SITE.description)}</description>
    <language>${SITE.lang}</language>
${items.join("\n")}
  </channel>
</rss>
`;
}

export function robotsTxt(): string {
  return `# Everyone may read everything. Answer engines are named on purpose: being
# quoted by them is how people who ask "can I forward email to Claude?" find
# this site. Opting out of any of them is a decision, not a default.
# The account app is not content; there is nothing to index behind it.
User-agent: *
Allow: /
Disallow: /app
Disallow: /login
Disallow: /api/

${["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Google-Extended"]
  .map((ua) => `User-agent: ${ua}\nAllow: /\nDisallow: /app\nDisallow: /login\nDisallow: /api/\n`)
  .join("\n")}
Sitemap: ${SITE.url}/sitemap.xml
`;
}
