import React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link } from "react-router-dom";

// Renders a blog post body (markdown) the way Astro's <Content /> did. Internal
// links (starting with "/") become React Router <Link>s so the SPA does not do
// a full page reload; external links stay plain anchors so they open normally.
const components: Components = {
  a({ href, children, ...props }) {
    // App routes go through the router; files (e.g. /regulamin.pdf) do not.
    if (href && href.startsWith("/") && !/\.[a-z0-9]+$/i.test(href.split("#")[0])) {
      return (
        <Link to={href} {...props}>
          {children}
        </Link>
      );
    }
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  },
};

/** "## 9. Title" gets id `${prefix}-9`, so a section can be linked (/privacy#en-9). */
function numberedHeadings(prefix: string): Components {
  return {
    h2({ children, node: _node, ...props }) {
      const n = typeof children === "string" ? /^(\d+)\./.exec(children)?.[1] : undefined;
      return (
        <h2 id={n ? `${prefix}-${n}` : undefined} {...props}>
          {children}
        </h2>
      );
    },
  };
}

export default function Markdown({
  children,
  headingIdPrefix,
}: {
  children: string;
  /** Give numbered h2 sections ids, e.g. "en" → #en-9. */
  headingIdPrefix?: string;
}): React.JSX.Element {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={
        headingIdPrefix ? { ...components, ...numberedHeadings(headingIdPrefix) } : components
      }
    >
      {children}
    </ReactMarkdown>
  );
}
