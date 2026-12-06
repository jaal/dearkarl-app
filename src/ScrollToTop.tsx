import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * React Router swaps the page without a reload, so the browser keeps the old
 * scroll position: a footer link would open the next page at its bottom.
 * After an in-app navigation, go to the top, or to the #anchor when the link
 * has one. The first load and Back/Forward (POP) are left to the browser.
 */
export default function ScrollToTop(): null {
  const { pathname, hash, key } = useLocation();
  const navigationType = useNavigationType();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (navigationType === "POP") return;
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        el.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash, key, navigationType]);

  return null;
}
