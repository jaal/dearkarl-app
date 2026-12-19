import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { continueWithGoogle, googleConsent, newEmail } from "./helpers";
import { publishedPosts, postUrl } from "../src/marketing/posts";

// UX/UI gate: every key page at desktop (1280) and phone (iPhone 13, 390)
// gets a visual-regression screenshot, an axe accessibility scan (serious and
// critical, WCAG 2.0/2.1 A+AA), and layout guards (no side-scroll also at
// 320px, no console or page errors, every image loaded, phone tap targets at
// least 24x24, no clipped button text). A last test checks internal links.
//
// Each page runs twice: the plain test in the "desktop" project and the
// "@mobile" one in the "phone" project (playwright.config.ts greps on it).
//
// Baselines live in e2e/ux.spec.ts-snapshots/ (named <page>-<project>-darwin.png).
// An intended visual change: `pnpm run test:ux:update`, and commit the new
// images in the same PR so the before/after shows in the diff.

test.use({ reducedMotion: "reduce" });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Fixed stand-ins for the values that differ on every run. Same length as
    the real ones, so swapping them in keeps the layout the same. */
const FIXED = {
  email: "ania.ux0000@example.com",
  hash: "abc123",
};

interface Watch {
  errors: string[];
}

/** Records console errors and uncaught page errors from here on. */
function watch(page: Page): Watch {
  const w: Watch = { errors: [] };
  page.on("console", (m) => {
    // Signed out, the app asks /api/active and gets the expected 401; the
    // browser logs that as a failed resource. Not an error of the page.
    if (m.type() === "error" && /status of 401/.test(m.text()) && m.location().url.endsWith("/api/active")) return;
    if (m.type() === "error") w.errors.push(`console: ${m.text()} (${m.location().url})`);
  });
  page.on("pageerror", (e) => w.errors.push(`pageerror: ${e.message}`));
  return w;
}

/** Waits until the page is still: fonts loaded, images decoded, no motion. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images).map((img) => {
        img.loading = "eager";
        return img.complete ? img.decode().catch(() => {}) : new Promise((r) => {
          img.addEventListener("load", r, { once: true });
          img.addEventListener("error", r, { once: true });
        });
      }),
    );
  });
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
  });
}

/** Replaces run-specific text with fixed stand-ins of the same shape, in
    text and in input values: the given swaps (the signed-up email, the
    address hash), every MCP token (karl_…), every local date-time and the footer year. */
async function normalise(page: Page, swaps: [string, string][]): Promise<void> {
  await page.evaluate((pairs) => {
    const swap = (s: string) =>
      pairs
        .reduce((acc, [from, to]) => acc.split(from).join(to), s)
        .replace(/karl_[0-9a-f]+/g, (m) => "karl_" + "0".repeat(m.length - 5))
        .replace(/\d{1,2}\/\d{1,2}\/\d{4}, \d{1,2}:\d{2}:\d{2}\s?[AP]M/g, "1/1/2026, 12:00:00 PM")
        .replace(/© \d{4}/g, "© 2026"); // the footer's year
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const next = swap(n.nodeValue ?? "");
      if (next !== n.nodeValue) n.nodeValue = next;
    }
    for (const el of Array.from(document.querySelectorAll("input, textarea"))) {
      const input = el as HTMLInputElement;
      const next = swap(input.value);
      if (next !== input.value) input.value = next;
    }
  }, swaps);
}

interface AuditOptions {
  /** axe rules turned off for this page only; each needs a UX-DEBT comment. */
  disableRules?: string[];
  /** Extra things to mask in the screenshot. */
  mask?: string[];
  /** Compare only the top this many CSS px of the page (long documents). */
  clipHeight?: number;
  swaps?: [string, string][];
}

const isPhone = (info: TestInfo) => info.project.name === "phone";

/** All the UX checks for the page as it is now. */
async function audit(page: Page, name: string, w: Watch, opts: AuditOptions = {}): Promise<void> {
  const info = test.info();
  await settle(page);

  // Layout: no side-scroll.
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return { scroll: el.scrollWidth, client: el.clientWidth };
  });
  expect(overflow.scroll, `${name}: page scrolls sideways`).toBeLessThanOrEqual(overflow.client);

  // Every image loaded.
  const broken = await page.evaluate(() =>
    Array.from(document.images)
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.currentSrc || img.src),
  );
  expect(broken, `${name}: images that did not load`).toEqual([]);

  // Button text clipped by overflow:hidden.
  const clipped = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("button, .btn, [role=button]"))
      .filter((el) => {
        const cs = getComputedStyle(el);
        const hides = (v: string) => v === "hidden" || v === "clip";
        if (!el.offsetParent) return false;
        return (
          (hides(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) ||
          (hides(cs.overflowY) && el.scrollHeight > el.clientHeight + 1)
        );
      })
      .map((el) => el.textContent?.trim()),
  );
  expect(clipped, `${name}: buttons with clipped text`).toEqual([]);

  // Phone tap targets: WCAG 2.2 2.5.8, at least 24x24 CSS px. Links inside a
  // sentence are exempt (the "inline" exception), as are hidden elements.
  if (isPhone(info)) {
    const small = await page.evaluate(() => {
      const out: string[] = [];
      const sel = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex='-1'])";
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        // A box that wraps the control (e.g. a label around a checkbox) counts as its target.
        const label = el.closest("label");
        const box = label ? label.getBoundingClientRect() : r;
        if (box.width >= 24 && box.height >= 24) continue;
        if (el.tagName === "A") {
          // A link inside a sentence (its parent holds words that are not
          // themselves links or buttons) is exempt.
          const parent = el.parentElement?.cloneNode(true) as HTMLElement | undefined;
          parent?.querySelectorAll("a, button, time").forEach((c) => c.remove());
          if (/\p{L}{2}/u.test(parent?.textContent ?? "")) continue;
        }
        out.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      return out;
    });
    expect(small, `${name}: tap targets under 24x24`).toEqual([]);
  }

  // Accessibility.
  let axe = new AxeBuilder({ page }).withTags(AXE_TAGS);
  if (opts.disableRules?.length) axe = axe.disableRules(opts.disableRules);
  const { violations } = await axe.analyze();
  const bad = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join("\n    ")}`);
  expect(bad, `${name}: accessibility violations`).toEqual([]);

  // Visual regression.
  await normalise(page, opts.swaps ?? []);
  const width = page.viewportSize()!.width;
  await expect(page).toHaveScreenshot(`${name}.png`, {
    fullPage: true,
    ...(opts.clipHeight ? { clip: { x: 0, y: 0, width, height: opts.clipHeight } } : {}),
    animations: "disabled",
    caret: "hide",
    maxDiffPixelRatio: 0.01,
    mask: [page.locator("time"), ...(opts.mask ?? []).map((s) => page.locator(s))],
  });

  // Also no side-scroll on the smallest common phone.
  if (isPhone(info)) {
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: size.height });
    const narrow = await page.evaluate(() => {
      const el = document.scrollingElement!;
      return { scroll: el.scrollWidth, client: el.clientWidth };
    });
    await page.setViewportSize(size);
    expect(narrow.scroll, `${name}: page scrolls sideways at 320px`).toBeLessThanOrEqual(narrow.client);
  }

  expect(w.errors, `${name}: console or page errors`).toEqual([]);
}

const post = publishedPosts()[0];

interface StaticPage {
  name: string;
  path: string;
  heading: string | RegExp;
  opts?: AuditOptions;
}

const PAGES: StaticPage[] = [
  { name: "home", path: "/", heading: /./ },
  { name: "forward-to-claude", path: "/forward-to-claude", heading: /./ },
  { name: "forward-to-chatgpt", path: "/forward-to-chatgpt", heading: /./ },
  { name: "forward-to-codex", path: "/forward-to-codex", heading: /./ },
  { name: "forward-to-cursor", path: "/forward-to-cursor", heading: /./ },
  { name: "blog", path: "/blog", heading: /./ },
  { name: "blog-post", path: postUrl(post), heading: post.title },
  // The legal pages are ~60,000px tall on a phone (8 MB per image); the top
  // 4,000px cover their layout (header, language switch, first sections).
  // Their wording is reviewed as text in privacyBody.ts / termsBody.ts.
  { name: "privacy", path: "/privacy", heading: "Privacy notice & imprint", opts: { clipHeight: 4000 } },
  { name: "terms", path: "/terms", heading: "Terms of Service", opts: { clipHeight: 4000 } },
  { name: "login", path: "/login", heading: /./ },
  { name: "not-found", path: "/no-such-page", heading: "Nothing at this address." },
  { name: "signup", path: "/app", heading: /Sign in with Google/ },
];

for (const p of PAGES) {
  for (const tag of ["", " @mobile"]) {
    test(`ux: ${p.name}${tag}`, async ({ page }) => {
      const w = watch(page);
      await page.goto(p.path);
      await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
      await audit(page, p.name, w, p.opts);
    });
  }
}

for (const tag of ["", " @mobile"]) {
  test(`ux: onboarding steps and account${tag}`, async ({ page }) => {
    const w = watch(page);
    const email = newEmail("ania");
    await page.goto("/app");
    await continueWithGoogle(page);
    await googleConsent(page, email);

    await expect(page.getByRole("heading", { name: "This is your address" })).toBeVisible();
    const address = (await page.locator("code.address").innerText()).trim();
    const hash = /-([a-z0-9]{6})@/.exec(address)![1];
    const swaps: [string, string][] = [
      [email, FIXED.email],
      [email.split("@")[0], FIXED.email.split("@")[0]],
      [`-${hash}@`, `-${FIXED.hash}@`],
    ];
    await audit(page, "step-address", w, { swaps });

    await page.getByRole("button", { name: "Next: connect Claude Code" }).click();
    await expect(page.getByRole("heading", { name: "Paste this into Claude Code" })).toBeVisible();
    await page.getByRole("button", { name: "Generate my token" }).click();
    const line = page.locator("code.mono", { hasText: "claude mcp add" });
    await expect(line).toBeVisible();
    await audit(page, "step-connect", w, { swaps });

    await page.getByRole("button", { name: "Next: check for new mail" }).click();
    await expect(page.getByRole("heading", { name: "Let Claude check for new mail" })).toBeVisible();
    await audit(page, "step-check-mail", w, { swaps });

    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
    await audit(page, "account", w, { swaps });
  });
}

// Internal links from every page above (and /sitemap.xml when it is served)
// answer below 400 and do not land on the 404 page. External links are skipped.
test("ux: internal links work", async ({ page, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const found = new Set<string>();
  const add = (href: string) => {
    const u = new URL(href, origin);
    if (u.origin !== origin) return;
    if (u.pathname.startsWith("/api/") || u.pathname === "/mcp") return; // endpoints, not pages
    found.add(u.pathname + u.search);
  };
  for (const p of PAGES) {
    await page.goto(p.path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    for (const href of await page.locator("a[href]").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href))) add(href);
  }
  const sitemap = await request.get("/sitemap.xml");
  if (sitemap.ok() && /xml/.test(sitemap.headers()["content-type"] ?? "")) {
    for (const m of (await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)) add(new URL(m[1]).pathname);
  }
  expect(found.size).toBeGreaterThan(5);

  const failures: string[] = [];
  for (const path of [...found].sort()) {
    const res = await request.get(path);
    if (res.status() >= 400) {
      failures.push(`${path}: ${res.status()}`);
      continue;
    }
    // The dev server answers every path with the app shell, so also check
    // the page itself is not the 404 page.
    const isFile = /\.[a-z0-9]+$/i.test(path.split("?")[0]);
    if (!isFile && /^text\/html/.test(res.headers()["content-type"] ?? "")) {
      await page.goto(path);
      await page.waitForLoadState("load");
      if (await page.getByRole("heading", { name: "Nothing at this address." }).count()) failures.push(`${path}: 404 page`);
    }
  }
  expect(failures).toEqual([]);
});
