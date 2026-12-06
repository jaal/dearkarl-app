import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import ScrollToTop from "../src/ScrollToTop";
import { APP_VERSION } from "../src/marketing/version";
import { ENTRIES } from "../src/marketing/Changelog";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("app version", () => {
  it("matches the newest changelog entry", () => {
    expect(APP_VERSION).toBe(ENTRIES[0].version);
  });
});

describe("ScrollToTop", () => {
  function setup() {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={["/a"]}>
        <ScrollToTop />
        <Routes>
          <Route path="/a" element={<><Link to="/b">to b</Link><Link to="/c#here">to c</Link></>} />
          <Route path="/b" element={<p>page b</p>} />
          <Route path="/c" element={<p id="here">page c</p>} />
        </Routes>
      </MemoryRouter>,
    );
    return scrollTo;
  }

  it("leaves the first load alone", () => {
    expect(setup()).not.toHaveBeenCalled();
  });

  it("goes to the top after a link to another page", () => {
    const scrollTo = setup();
    act(() => {
      fireEvent.click(screen.getByText("to b"));
    });
    expect(screen.getByText("page b")).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("goes to the anchor when the link has one", () => {
    const scrollTo = setup();
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    act(() => {
      fireEvent.click(screen.getByText("to c"));
    });
    expect(into).toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
