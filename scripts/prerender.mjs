// Writes the marketing site as static HTML into dist/client, after both builds
// have run (see "build" in package.json):
//
//   vite build                                  → dist/client (shell + assets), dist/dearkarl_app (Worker)
//   vite build -c vite.prerender.config.ts      → dist-ssr/entry-server.js (Node, not deployed)
//   node scripts/prerender.mjs                  → this file
//
// Why: without it every URL on dearkarl.com answered with the same empty
// <div id="root"></div>, and the posts, titles and JSON-LD existed only after
// JavaScript ran. Most answer-engine crawlers never run it, so to them the
// site was blank. Now each marketing page is a real file with its text in it;
// the browser still loads the same bundle and hydrates it.
//
// The account app (/app, /app/reconnect, /login) stays a client-only shell:
// those files are copies of the untouched template.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const client = join(root, "dist", "client");
const ssr = await import(pathToFileURL(join(root, "dist-ssr", "entry-server.js")).href);

const template = await readFile(join(client, "index.html"), "utf8");
const MOUNT = '<div id="root"></div>';
if (!template.includes(MOUNT)) throw new Error(`prerender: ${MOUNT} not found in dist/client/index.html`);

// The template's own <title> and description are the fallback for the shell;
// a prerendered page replaces them with its own.
const stripHead = (html) =>
  html.replace(/<title>[\s\S]*?<\/title>\s*/, "").replace(/<meta\s+name="description"[\s\S]*?\/>\s*/, "");

async function write(file, body) {
  const out = join(client, file);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, body);
  console.log(`prerender: ${file} (${body.length} bytes)`);
}

// 1. The app shell, before index.html is overwritten by the home page.
for (const file of ["app.html", "app/reconnect.html", "login.html"]) {
  await write(file, template);
}

// 2. One file per marketing page.
for (const t of ssr.prerenderTargets()) {
  const { html, head } = ssr.render(t.path);
  if (!html.includes("<h1")) throw new Error(`prerender: ${t.path} rendered no <h1>`);
  const page = stripHead(template)
    .replace("</head>", `  ${head}\n  </head>`)
    .replace(MOUNT, `<div id="root">${html}</div>`);
  await write(t.file, page);
}

// 3. The plain files crawlers ask for by name.
await write("sitemap.xml", ssr.sitemapXml());
await write("robots.txt", ssr.robotsTxt());
await write("llms.txt", ssr.llmsTxt());
await write("blog/rss.xml", ssr.rssXml());

// 4. Real 404s in the deployed site. wrangler.json says
// "single-page-application" because the dev server (pnpm dev, e2e) has no
// prerendered files: there, every page has to fall back to the shell. The
// build has a file for every page, including /app and /login, so the config
// it deploys (dist/dearkarl_app/wrangler.json, which `wrangler deploy` reads
// via .wrangler/deploy/config.json) switches unknown paths to 404.html.
const deployConfig = join(root, "dist", "dearkarl_app", "wrangler.json");
const config = JSON.parse(await readFile(deployConfig, "utf8"));
if (!config.assets) throw new Error(`prerender: no assets section in ${deployConfig}`);
config.assets.not_found_handling = "404-page";
await writeFile(deployConfig, JSON.stringify(config));
console.log("prerender: dist/dearkarl_app/wrangler.json → not_found_handling: 404-page");
