import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Home from "../src/marketing/Home";
import BlogIndex from "../src/marketing/BlogIndex";
import BlogPost from "../src/marketing/BlogPost";
import Privacy from "../src/marketing/Privacy";
import Terms from "../src/marketing/Terms";
import NotFound from "../src/marketing/NotFound";
import Changelog from "../src/marketing/Changelog";
import { resetSignedIn } from "../src/marketing/useSignedIn";

// No vitest globals here, so Testing Library cannot unmount on its own; without
// this, every render piles up in one document and ids like #faq repeat.
afterEach(cleanup);

describe("marketing pages", () => {
  it("lists the changelog newest first, with dates", () => {
    render(
      <MemoryRouter>
        <Changelog />
      </MemoryRouter>,
    );
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual([
      "Read your mail in ChatGPT too",
      "GitHub saves only to your own account",
      "Ask Claude what's new since last time",
      "Hidden text stays out of your files",
      "Turn off service statistics",
      "Sign in with GitHub, and save to a private repo",
      "dearkarl opens",
    ]);
    expect(screen.getByText("v1.3.0")).toBeTruthy();
    expect(screen.getByText("v1.2.3")).toBeTruthy();
    expect(screen.getByText("v1.2.2")).toBeTruthy();
    expect(screen.getByText("v1.2.1")).toBeTruthy();
    expect(screen.getByText("v1.2.0")).toBeTruthy();
    expect(screen.getByText("v1.0.0")).toBeTruthy();
    expect(screen.getByText("17 December 2026").getAttribute("datetime")).toBe("2026-12-17");
    expect(screen.getByText("8 December 2026").getAttribute("datetime")).toBe("2026-12-08");
    for (const d of screen.getAllByText("6 December 2026")) expect(d.getAttribute("datetime")).toBe("2026-12-06");
    for (const t of screen.getAllByText("5 December 2026")) expect(t.getAttribute("datetime")).toBe("2026-12-05");
    expect(screen.getByText("28 November 2026").getAttribute("datetime")).toBe("2026-11-28");
  });

  it("renders the home hero, with no waiting list", () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Email anything to your AI." }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Your AI never sees your mailbox\. Only what you send it\./i),
    ).toBeTruthy();
    expect(screen.getByText(/How it works/i)).toBeTruthy();
    expect(screen.queryByText(/waiting list/i)).toBeNull();
  });

  it("puts the primary CTA in the hero and links privacy doubts to the FAQ", () => {
    const { container } = render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const heroCta = container.querySelector(".hero .btn");
    expect(heroCta?.textContent).toBe("Create your free address");
    expect(heroCta?.getAttribute("href")).toBe("/app");
    expect(container.querySelector("#faq")).toBeTruthy();
    const faqLinks = [...container.querySelectorAll('a[href="#faq"]')];
    expect(faqLinks.length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/Two more questions/);
    expect(container.textContent).not.toMatch(/no token is ever shown/);
    expect(container.textContent).toMatch(/claude mcp add/);
  });

  it("shows Register (Google sign-up) and Log in (emailed code) in the top bar", () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const nav = screen.getByRole("navigation", { name: "Account" });
    const links = [...nav.querySelectorAll("a")];
    expect(links.map((a) => a.textContent)).toEqual(["Register", "Log in"]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/app", "/login"]);
  });

  it("shows My account instead of Register / Log in when signed in", async () => {
    resetSignedIn();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ signedIn: true })));
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const nav = screen.getByRole("navigation", { name: "Account" });
    await waitFor(() => expect(nav.textContent).toBe("My account"));
    expect(nav.querySelector("a")?.getAttribute("href")).toBe("/app");
    expect(screen.getAllByText("Go to my account").length).toBe(1);
    expect(fetchMock).toHaveBeenCalledOnce();
    fetchMock.mockRestore();
    resetSignedIn();
  });

  it("renders the blog index", () => {
    render(
      <MemoryRouter>
        <BlogIndex />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("Blog").length).toBeGreaterThan(0);
    expect(screen.getByText(/What can an AI learn about you from your email/i)).toBeTruthy();
  });

  it("renders a blog post", () => {
    render(
      <MemoryRouter initialEntries={["/blog/what-ai-knows-from-your-email"]}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPost />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/What can an AI learn about you from your email/i)).toBeTruthy();
  });

  it("renders privacy and terms", () => {
    render(
      <MemoryRouter>
        <Privacy />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/Polityka prywatności/i).length).toBeGreaterThan(0);
    // Numbered sections can be linked, e.g. the account page's /privacy#en-9.
    expect(document.getElementById("en-9")?.textContent).toMatch(/^9\. The hosted service/);
    expect(document.getElementById("pl-11")?.textContent).toMatch(/^11\. Twoje prawa/);

    render(
      <MemoryRouter>
        <Terms />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/Regulamin/i).length).toBeGreaterThan(0);
  });

  it("renders the not-found page", () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/Nothing at this address/i).length).toBeGreaterThan(0);
  });
});
