import { useEffect } from "react";
import { SITE, siteGraph } from "./site";

// Sets a page's <title>, <meta name="description">, canonical link and JSON-LD
// block. Two paths, one source of truth:
//
// - At build time (scripts/prerender.mjs) the page is rendered to a string and
//   there is no document. A collector registered with collectPageMeta() gets
//   the meta during render, and headTags() turns it into HTML that goes into
//   that page's static file, so crawlers and answer engines read it without JS.
// - In the browser the effect below keeps the head in step on client-side
//   navigation. It reuses the tags the prerender wrote (marked data-dk), so a
//   hydrated page never ends up with two JSON-LD blocks.

export interface PageMeta {
  title: string;
  description: string;
  /** Extra schema.org nodes for this page, merged with Organization + WebSite. */
  graph?: object[];
}

let collector: ((meta: PageMeta) => void) | null = null;

/** Build time only: receive the meta of the page being rendered. */
export function collectPageMeta(fn: ((meta: PageMeta) => void) | null): void {
  collector = fn;
}

function jsonLd(meta: PageMeta): string {
  const graph = [...siteGraph(), ...(meta.graph ?? [])];
  // Escape "<" so no string in the data can close the <script> tag early.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

const escAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The head tags for one page, as HTML. `path` is the canonical path ("/blog/x"). */
export function headTags(meta: PageMeta, path: string | null): string {
  const tags = [
    `<title>${escAttr(meta.title)}</title>`,
    `<meta name="description" content="${escAttr(meta.description)}" />`,
  ];
  if (path !== null) tags.push(`<link rel="canonical" href="${escAttr(SITE.url + path)}" data-dk />`);
  tags.push(`<script type="application/ld+json" data-dk>${jsonLd(meta)}</script>`);
  return tags.join("\n    ");
}

function ensureMeta(name: string, content: string) {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

export default function usePageMeta(meta: PageMeta): void {
  // Render-time, so it runs during renderToString, where effects never do.
  collector?.(meta);

  useEffect(() => {
    document.title = meta.title;
    ensureMeta("description", meta.description);

    // A canonical link from the prerender names one page; after a client-side
    // move to another page it would be wrong, so point it at where we are.
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"][data-dk]');
    if (canonical) canonical.href = SITE.url + window.location.pathname;

    let el = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"][data-dk]');
    if (!el) {
      el = document.createElement("script");
      el.type = "application/ld+json";
      el.setAttribute("data-dk", "");
      document.head.appendChild(el);
    }
    el.textContent = jsonLd(meta);
  }, [meta.title, meta.description, meta.graph]);
}
