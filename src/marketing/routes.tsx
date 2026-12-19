import { Navigate, Route } from "react-router-dom";
import Home from "./Home.tsx";
import BlogIndex from "./BlogIndex.tsx";
import BlogPost from "./BlogPost.tsx";
import Privacy from "./Privacy.tsx";
import Terms from "./Terms.tsx";
import NotFound from "./NotFound.tsx";
import ForwardToClaude from "./ForwardToClaude.tsx";
import ForwardToChatGPT from "./ForwardToChatGPT.tsx";
import ForwardToCodex from "./ForwardToCodex.tsx";
import ForwardToCursor from "./ForwardToCursor.tsx";
import Changelog from "./Changelog.tsx";
import { publishedPosts, postUrl } from "./posts.ts";

// The marketing site's routes, shared by the browser entry (src/index.tsx) and
// the build-time prerender (src/entry-server.tsx). Keeping them in one place
// is what lets the prerendered HTML hydrate cleanly: both sides render the
// same tree for the same path.
export const marketingRoutes = (
  <>
    <Route path="/blog" element={<BlogIndex />} />
    <Route path="/blog/:slug" element={<BlogPost />} />
    <Route path="/forward-to-claude" element={<ForwardToClaude />} />
    <Route path="/forward-to-chatgpt" element={<ForwardToChatGPT />} />
    <Route path="/forward-to-codex" element={<ForwardToCodex />} />
    <Route path="/forward-to-cursor" element={<ForwardToCursor />} />
    <Route path="/changelog" element={<Changelog />} />
    <Route path="/privacy" element={<Privacy />} />
    <Route path="/terms" element={<Terms />} />
    {/* Static hosting answers these with a 301 (public/_redirects); these
        cover client-side navigation only. */}
    <Route path="/polityka-prywatnosci" element={<Navigate to="/privacy#pl" replace />} />
    <Route path="/regulamin" element={<Navigate to="/terms#pl" replace />} />
    <Route path="/" element={<Home />} />
    <Route path="*" element={<NotFound />} />
  </>
);

/** Every path written to a static HTML file at build time, plus where it goes
    in dist/client. The 404 page is rendered from a path that matches nothing. */
export function prerenderTargets(): { path: string; file: string; canonical: string | null }[] {
  return [
    { path: "/", file: "index.html", canonical: "/" },
    { path: "/blog", file: "blog.html", canonical: "/blog" },
    { path: "/forward-to-claude", file: "forward-to-claude.html", canonical: "/forward-to-claude" },
    { path: "/forward-to-chatgpt", file: "forward-to-chatgpt.html", canonical: "/forward-to-chatgpt" },
    { path: "/forward-to-codex", file: "forward-to-codex.html", canonical: "/forward-to-codex" },
    { path: "/forward-to-cursor", file: "forward-to-cursor.html", canonical: "/forward-to-cursor" },
    { path: "/changelog", file: "changelog.html", canonical: "/changelog" },
    { path: "/privacy", file: "privacy.html", canonical: "/privacy" },
    { path: "/terms", file: "terms.html", canonical: "/terms" },
    ...publishedPosts().map((p) => ({
      path: postUrl(p),
      file: `${postUrl(p).slice(1)}.html`,
      canonical: postUrl(p),
    })),
    { path: "/__not-found__", file: "404.html", canonical: null },
  ];
}
