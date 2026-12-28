import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter } from "react-router-dom";
import App, { resetExchangedCodes } from "../src/App";
import * as server from "../src/server";

vi.mock("../src/server", () => ({
  DRIVE_ACCESS_LOST: "drive-access-lost",
  DRIVE_SCOPE_MISSING: "drive-scope-missing",
  TERMS_NOT_ACCEPTED: "terms-not-accepted",
  getBuildNotes: vi.fn().mockResolvedValue(false),
  setBuildNotes: vi.fn(),
  getAnalyticsObjection: vi.fn().mockResolvedValue(false),
  setAnalyticsObjection: vi.fn(),
  getActiveSession: vi.fn(),
  getLoginUrl: vi.fn(),
  // GitHub off: the sign-up screen stays as it was (decisions/0016).
  getGitHubAvailable: vi.fn().mockResolvedValue(false),
  // Dropbox off, same reason (phase 6).
  getDropboxAvailable: vi.fn().mockResolvedValue(false),
  // Microsoft off, same reason (phase 3).
  getMicrosoftAvailable: vi.fn().mockResolvedValue(false),
  logout: vi.fn(),
  requestToken: vi.fn(),
  deleteAccount: vi.fn(),
  // The account page lists personal access tokens on mount.
  listApiTokens: vi.fn().mockResolvedValue([]),
}));

const mocked = vi.mocked(server);
const session = { userEmail: "ann@example.com", karlEmail: "abc123@dearkarl.com" };

// jsdom cannot navigate; record where the app sends the browser instead.
let location: { href: string; replace: (url: string) => void };
beforeEach(() => {
  sessionStorage.clear();
  resetExchangedCodes();
  vi.clearAllMocks();
  location = {
    href: "http://localhost/app",
    replace: (url: string) => {
      location.href = url;
    },
  };
  Object.defineProperty(window, "location", { value: location, configurable: true });
  vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
});
afterEach(cleanup);

describe("sign-up boxes", () => {
  it("keeps Continue with Google off until the terms box is ticked, then carries both boxes", async () => {
    mocked.getActiveSession.mockResolvedValue(null);
    mocked.getLoginUrl.mockResolvedValue({ url: "https://accounts.google.com/x" });
    render(<MemoryRouter><App code={null} /></MemoryRouter>);

    const button = (await screen.findByRole("button", { name: /Continue with Google/ })) as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");

    // Pressed while off: no trip to Google; the tip says why and the box gets focus.
    fireEvent.click(button);
    expect(mocked.getLoginUrl).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toMatch(/I accept the Terms of use/);
    expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: /I accept the Terms of use/ }));

    fireEvent.click(screen.getByRole("checkbox", { name: /Send me build notes/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /I accept the Terms of use/ }));
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(location.href).toBe("https://accounts.google.com/x"));
    expect(sessionStorage.getItem("dk_signup_terms")).toBe("1");
    expect(sessionStorage.getItem("dk_signup_build_notes")).toBe("1");
  });

  it("sends the boxes with the code, and clears them after", async () => {
    sessionStorage.setItem("dk_signup_terms", "1");
    mocked.requestToken.mockResolvedValue({ isNewUser: true } as never);
    render(<MemoryRouter><App code="ok" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    expect(mocked.requestToken).toHaveBeenCalledWith("ok", { acceptedTerms: true, buildNotes: false });
    expect(sessionStorage.getItem("dk_signup_terms")).toBeNull();
  });

  it("tells someone who signed up with an existing account that they were signed in to it", async () => {
    sessionStorage.setItem("dk_signup_terms", "1");
    mocked.requestToken.mockResolvedValue({ isNewUser: false } as never);
    render(<MemoryRouter><App code="ok" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(session as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    expect(await screen.findByText(/You already had an account/)).toBeTruthy();
  });

  it("says nothing of the kind after a plain log-in", async () => {
    mocked.requestToken.mockResolvedValue({ isNewUser: false } as never);
    render(<MemoryRouter><App code="ok" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(session as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    await screen.findByText(/Leaving/);
    expect(screen.queryByText(/You already had an account/)).toBeNull();
  });

  it("says why, on the sign-in page, when the server refused for the terms", async () => {
    mocked.requestToken.mockResolvedValue("terms-not-accepted" as never);
    render(<MemoryRouter><App code="ok" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(null);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Terms of use/);
  });
});

describe("OAuth callback", () => {
  it("shows an error on the sign-in page when the code exchange fails", async () => {
    mocked.requestToken.mockResolvedValue(null);
    render(<MemoryRouter><App code="bad" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(null);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    expect((await screen.findByRole("alert")).textContent).toMatch(/didn't go through/);
  });

  it("returns a failed reconnect to the reconnect page with the error", async () => {
    sessionStorage.setItem("dk_reconnecting", String(Date.now()));
    mocked.requestToken.mockResolvedValue(null);
    render(<MemoryRouter><App code="bad" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app/reconnect"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(null);
    render(<MemoryRouter><App code={null} reconnect /></MemoryRouter>);
    expect((await screen.findByRole("alert")).textContent).toMatch(/didn't go through/);
  });

  it("confirms a reconnect on the account page", async () => {
    sessionStorage.setItem("dk_reconnecting", String(Date.now()));
    mocked.requestToken.mockResolvedValue({ isNewUser: false } as never);
    render(<MemoryRouter><App code="ok" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(session as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    expect(await screen.findByText(/Drive access renewed/i)).toBeTruthy();
  });

  it("ignores a reconnect that was abandoned long ago", async () => {
    sessionStorage.setItem("dk_reconnecting", String(Date.now() - 60 * 60 * 1000));
    mocked.requestToken.mockResolvedValue({ isNewUser: false } as never);
    render(<MemoryRouter><App code="ok" /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app"));
    cleanup();

    mocked.getActiveSession.mockResolvedValue(session as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    await screen.findAllByText(/Sign out|Log out/i);
    expect(screen.queryByText(/Drive access renewed/i)).toBeNull();
  });
});

describe("/app/reconnect", () => {
  it("keeps the button usable while the session check is pending", async () => {
    mocked.getActiveSession.mockReturnValue(new Promise(() => {}));
    mocked.getLoginUrl.mockReturnValue(new Promise(() => {}));
    render(<MemoryRouter><App code={null} reconnect /></MemoryRouter>);
    const button = screen.getByRole("button", { name: "Reconnect Google Drive" });
    expect((button as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(button);
    const busy = await screen.findByRole("button", { name: "Opening Google…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("dropbox sign-up and connect", () => {
  it("shows the Dropbox button when the deployment offers it, and starts the flow gated on terms", async () => {
    mocked.getActiveSession.mockResolvedValue(null);
    mocked.getDropboxAvailable.mockResolvedValue(true);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);

    const button = (await screen.findByRole("button", { name: /Continue with Dropbox/ })) as HTMLButtonElement;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    // Not navigated yet: the terms box is the gate.
    expect(screen.getByRole("status").textContent).toMatch(/I accept the Terms of use/);

    fireEvent.click(screen.getByRole("checkbox", { name: /I accept the Terms of use/ }));
    expect(button.getAttribute("aria-disabled")).toBe("false");
    fireEvent.click(button);
    await waitFor(() => expect(location.href).toBe("/api/dropbox/start?terms=1"));
  });

  it("a Dropbox 'new' outcome runs onboarding, and a 'connected' one goes to the account page", async () => {
    // ?dropbox=new — a new account was just made, so a session exists; the app
    // reads the outcome off the URL and starts onboarding.
    mocked.getActiveSession.mockResolvedValue(session as never);
    location.href = "http://localhost/app?dropbox=new";
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    await screen.findByText(/This is your address/);
    expect(sessionStorage.getItem("dk_flow_stage")).toBe("address");

    cleanup();
    // ?dropbox=connected — a returning connect; straight to the account page.
    location.href = "http://localhost/app?dropbox=connected";
    mocked.getActiveSession.mockResolvedValue(session as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    expect(await screen.findByText(/Leaving/)).toBeTruthy();
  });
});

describe("deleting the account", () => {
  it("asks once more, deletes, and says so on the sign-in page", async () => {
    mocked.getActiveSession.mockResolvedValue(session as never);
    mocked.deleteAccount.mockResolvedValue(true);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Delete account" }));
    expect(mocked.deleteAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Yes, delete my account/i }));
    await waitFor(() => expect(location.href).toBe("/app"));
    expect(mocked.deleteAccount).toHaveBeenCalledOnce();
    cleanup();

    mocked.getActiveSession.mockResolvedValue(null as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    expect(await screen.findByText(/Your account is deleted/i)).toBeTruthy();
  });

  it("stays on the account page with an error when deletion fails", async () => {
    mocked.getActiveSession.mockResolvedValue(session as never);
    mocked.deleteAccount.mockResolvedValue(false);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Delete account" }));
    fireEvent.click(screen.getByRole("button", { name: /Yes, delete my account/i }));
    expect(await screen.findByText(/Could not delete your account/i)).toBeTruthy();
    expect(location.href).toBe("http://localhost/app");
  });
});

describe("OAuth code exchange", () => {
  it("exchanges a code once, even when StrictMode runs effects twice", async () => {
    mocked.requestToken.mockResolvedValue({ isNewUser: true } as never);
    render(
      <StrictMode>
        <MemoryRouter>
          <App code="single-use" />
        </MemoryRouter>
      </StrictMode>,
    );
    await waitFor(() => expect(location.href).toBe("/app"));
    expect(mocked.requestToken).toHaveBeenCalledTimes(1);
  });
});

describe("one-shot notices under StrictMode (effects run twice in dev)", () => {
  it("still shows 'Your account is deleted'", async () => {
    sessionStorage.setItem("dk_account_deleted", "1");
    mocked.getActiveSession.mockResolvedValue(null as never);
    render(
      <StrictMode>
        <MemoryRouter>
          <App code={null} />
        </MemoryRouter>
      </StrictMode>,
    );
    expect(await screen.findByText(/Your account is deleted/i)).toBeTruthy();
  });

  it("still shows 'Drive access renewed'", async () => {
    sessionStorage.setItem("dk_reconnected", "1");
    mocked.getActiveSession.mockResolvedValue(session as never);
    render(
      <StrictMode>
        <MemoryRouter>
          <App code={null} />
        </MemoryRouter>
      </StrictMode>,
    );
    expect(await screen.findByText(/Drive access renewed/i)).toBeTruthy();
  });
});

describe("signed in, but Google access is gone", () => {
  it("sends /app to the reconnect page", async () => {
    mocked.getActiveSession.mockResolvedValue("drive-access-lost" as never);
    render(<MemoryRouter><App code={null} /></MemoryRouter>);
    await waitFor(() => expect(location.href).toBe("/app/reconnect"));
  });

  it("stays on the reconnect page itself", async () => {
    mocked.getActiveSession.mockResolvedValue("drive-access-lost" as never);
    render(<MemoryRouter><App code={null} reconnect /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Reconnect your Google Drive" })).toBeTruthy();
    expect(location.href).toBe("http://localhost/app");
  });
});
