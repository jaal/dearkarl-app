import { afterEach, describe, expect, it, vi } from "vitest";
import GoogleDrive from "../worker/google/drive";
import { savedConfirmation, savedEmail } from "../worker/api/messages";

const mocks = vi.hoisted(() => ({ listActiveTokens: vi.fn(), listUserGrants: vi.fn() }));

// The real library imports cloudflare:workers, which node cannot load.
vi.mock("@cloudflare/workers-oauth-provider", () => ({
  OAuthProvider: class {},
  AuthorizationError: class extends Error {},
  CimdFetchError: class extends Error {},
  getOAuthApi: () => ({ listUserGrants: mocks.listUserGrants }),
}));
vi.mock("../worker/db", async (orig) => ({
  ...(await orig<object>()),
  ApiTokensDB: class {
    listActiveTokens = mocks.listActiveTokens;
  },
}));

const { hasClaudeConnection } = await import("../worker/mcp/oauth");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("save confirmation", () => {
  it("later saves get the usual mail", () => {
    expect(savedConfirmation({ first: false, claudeConnected: true })).toEqual(savedEmail());
  });

  it("the first save congratulates and, when Claude is connected, says to ask it", () => {
    const m = savedConfirmation({ first: true, claudeConnected: true });
    expect(m.subject).toBe("Congratulations, your first email is saved");
    expect(m.html).toContain("ask Claude");
    expect(m.html).not.toContain("connect DearKarl to Claude");
  });

  it("the first save, with no connection yet, says to connect on My account", () => {
    const m = savedConfirmation({ first: true, claudeConnected: false });
    expect(m.html).toContain("connect DearKarl to Claude");
    expect(m.html).toContain('href="https://dearkarl.com/app"');
    expect(m.html).not.toContain("ask Claude");
    expect(m.html).toContain("6912215667");
  });
});

describe("GoogleDrive.hasFiles", () => {
  it.each([
    [{ files: [] }, false],
    [{ files: [{ id: "f" }] }, true],
  ])("%o -> %s", async (body, expected) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    vi.stubGlobal("fetch", fetchMock);
    expect(await new GoogleDrive("t").hasFiles("folder")).toBe(expected);
    expect(String(fetchMock.mock.calls[0][0])).toContain("pageSize=1");
  });

  it("throws on a Drive error, so the caller can fall back", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 500 })));
    await expect(new GoogleDrive("t").hasFiles("folder")).rejects.toThrow();
  });
});

describe("hasClaudeConnection", () => {
  const env = { DB: {} } as never;

  it("a live personal token counts, without asking for grants", async () => {
    mocks.listActiveTokens.mockResolvedValue([{ id: 1 }]);
    expect(await hasClaudeConnection(env, "ann@example.com")).toBe(true);
    expect(mocks.listUserGrants).not.toHaveBeenCalled();
  });

  it("a connector grant counts", async () => {
    mocks.listActiveTokens.mockResolvedValue([]);
    mocks.listUserGrants.mockResolvedValue({ items: [{ id: "g" }] });
    expect(await hasClaudeConnection(env, "ann@example.com")).toBe(true);
  });

  it("neither means not connected", async () => {
    mocks.listActiveTokens.mockResolvedValue([]);
    mocks.listUserGrants.mockResolvedValue({ items: [] });
    expect(await hasClaudeConnection(env, "ann@example.com")).toBe(false);
  });
});
