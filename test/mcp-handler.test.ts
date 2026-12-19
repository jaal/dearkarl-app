import { beforeEach, describe, expect, it, vi } from "vitest";
import { mcpHandler } from "../worker/mcp/handler";

// The OAuth provider (worker/mcp/oauth.ts) checks the bearer token before
// the handler runs and passes the account as ctx.props; these tests start
// from there. The handler news up UsersDB, GoogleToken and GoogleDrive
// internally, so we replace those modules.
const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUserTokens: vi.fn(),
  checkGoogleTokenValidity: vi.fn(),
  refreshAccessToken: vi.fn(),
  revokeGoogleToken: vi.fn(),
  getRootFolderId: vi.fn(),
  listFiles: vi.fn(),
  getFileMeta: vi.fn(),
  getFileContent: vi.fn(),
}));

vi.mock("../worker/db", () => ({
  default: class {
    getUser = mocks.getUser;
    updateUserTokens = mocks.updateUserTokens;
  },
}));

vi.mock("../worker/google/token", () => ({
  default: class {
    checkGoogleTokenValidity = mocks.checkGoogleTokenValidity;
    refreshAccessToken = mocks.refreshAccessToken;
    revokeGoogleToken = mocks.revokeGoogleToken;
  },
}));

vi.mock("../worker/google/drive", () => ({
  default: class {
    getRootFolderId = mocks.getRootFolderId;
    listFiles = mocks.listFiles;
    getFileMeta = mocks.getFileMeta;
    getFileContent = mocks.getFileContent;
  },
  DriveAuthError: class extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = "DriveAuthError";
    }
  },
}));

const MOCK_USER = {
  email: "user@example.com",
  login: "karl-login",
  access_token: "google-access",
  access_expires: Date.now() + 60_000,
  refresh_token: "google-refresh",
};

const noDb = {} as never;
const DRIVE = "https://www.googleapis.com/auth/drive.file";
/** What the OAuth provider hands the handler for a valid token. */
const noCtx = {
  waitUntil: () => {},
  props: { email: "user@example.com" },
} as unknown as ExecutionContext;

function mcpCall(body: unknown) {
  return new Request("https://example.com/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Streamable HTTP requires the client to accept both formats.
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
}

function toolCall(name: string, args: Record<string, unknown> = {}) {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  };
}

async function callTool(name: string, args?: Record<string, unknown>) {
  const res = await mcpHandler(mcpCall(toolCall(name, args)), { DB: noDb, GOOGLE_CLIENT_SECRET: "{}" } as never, noCtx);
  expect(res.status).toBe(200);
  const body = await res.json();
  if (body.error) throw new Error(`JSON-RPC error: ${JSON.stringify(body.error)}`);
  return body.result as any;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue(MOCK_USER);
  mocks.checkGoogleTokenValidity.mockResolvedValue({ valid: true, scope: DRIVE });
  mocks.getRootFolderId.mockResolvedValue("folder-1");
});

describe("authentication", () => {
  it("answers 401 when no account is attached (the provider let nothing through)", async () => {
    const res = await mcpHandler(
      mcpCall({ jsonrpc: "2.0", id: 1, method: "ping" }),
      { DB: noDb, GOOGLE_CLIENT_SECRET: "{}" } as never,
      { waitUntil: () => {} } as unknown as ExecutionContext,
    );
    expect(res.status).toBe(401);
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("answers 401 when the account behind the token was deleted", async () => {
    mocks.getUser.mockResolvedValue(null);
    const res = await mcpHandler(
      mcpCall({ jsonrpc: "2.0", id: 1, method: "ping" }),
      { DB: noDb, GOOGLE_CLIENT_SECRET: "{}" } as never,
      noCtx,
    );
    expect(res.status).toBe(401);
  });
});

describe("initialize", () => {
  it("returns server info", async () => {
    const res = await mcpHandler(
      mcpCall({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
      }),
      { DB: noDb, GOOGLE_CLIENT_SECRET: "{}" } as never,
      noCtx,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.serverInfo.name).toBe("dear-karl");
    expect(body.result.serverInfo.title).toBe("DearKarl");
    expect(body.result.serverInfo.icons).toEqual([
      { src: "https://dearkarl.com/icon.png", mimeType: "image/png", sizes: ["512x512"] },
    ]);
  });
});

describe("tools/list", () => {
  // OpenAI's plugin review (guideline 6.3) wants all three hints as explicit
  // booleans on every tool; Claude's directory reads readOnlyHint.
  it("marks both tools read-only, non-destructive and closed-world", async () => {
    const res = await mcpHandler(
      mcpCall({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      { DB: noDb, GOOGLE_CLIENT_SECRET: "{}" } as never,
      noCtx,
    );
    const body = await res.json();
    const tools = body.result.tools as { name: string; annotations: unknown }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["list_files", "read_file"]);
    for (const t of tools)
      expect(t.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
  });
});

describe("list_files", () => {
  it("returns metadata for the user's dearkarl folder", async () => {
    mocks.listFiles.mockResolvedValue([
      { id: "f1", name: "notes.txt", mimeType: "text/plain", size: 5, modifiedTime: "2026-01-01T00:00:00Z" },
    ]);

    const result = await callTool("list_files");

    expect(mocks.getRootFolderId).toHaveBeenCalled();
    expect(result.structuredContent).toEqual({
      files: [
        { id: "f1", name: "notes.txt", mimeType: "text/plain", size: 5, modifiedTime: "2026-01-01T00:00:00Z" },
      ],
    });
    expect(result.content[0].text).toContain("notes.txt");
    expect(result.isError).toBeFalsy();
  });

  it("with since, lists only files at or after it, and keeps files with no time", async () => {
    const f = (id: string, modifiedTime: string | null) => ({
      id, name: `${id}.md`, mimeType: "text/markdown", size: 1, modifiedTime,
    });
    mocks.listFiles.mockResolvedValue([
      f("old", "2026-12-06T09:00:00Z"),
      f("same", "2026-12-06T10:00:00Z"),
      f("new", "2026-12-06T11:00:00.500Z"),
      f("untimed", null),
    ]);

    const result = await callTool("list_files", { since: "2026-12-06T10:00:00Z" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.files.map((x: { id: string }) => x.id)).toEqual(["same", "new", "untimed"]);
  });

  it("without since, lists everything", async () => {
    mocks.listFiles.mockResolvedValue([
      { id: "a", name: "a.md", mimeType: "text/markdown", size: 1, modifiedTime: "2020-01-01T00:00:00Z" },
    ]);
    const result = await callTool("list_files", {});
    expect(result.structuredContent.files).toHaveLength(1);
  });

  it("rejects a since that is not a timestamp, without touching storage", async () => {
    const result = await callTool("list_files", { since: "yesterday" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("ISO 8601");
    expect(mocks.listFiles).not.toHaveBeenCalled();
  });

  it("reports re-auth needed when the Drive token cannot be refreshed", async () => {
    mocks.checkGoogleTokenValidity.mockResolvedValue({ valid: false });
    mocks.refreshAccessToken.mockRejectedValue(new Error("refresh failed"));

    const result = await callTool("list_files");

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("re-authorization required");
  });

  it("surfaces a generic Drive error", async () => {
    mocks.getRootFolderId.mockRejectedValue(
      new (class extends Error {
        constructor() {
          super("boom");
        }
      })(),
    );

    const result = await callTool("list_files");

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Drive error");
  });
});

describe("read_file", () => {
  it("reads by file id", async () => {
    mocks.getFileMeta.mockResolvedValue({ id: "f1", name: "notes.txt", mimeType: "text/plain" });
    mocks.getFileContent.mockResolvedValue({ content: "hello world", truncated: false });

    const result = await callTool("read_file", { fileId: "f1" });

    expect(mocks.getFileMeta).toHaveBeenCalledWith("f1");
    expect(mocks.getFileContent).toHaveBeenCalledWith("f1", "text/plain");
    expect(result.structuredContent).toMatchObject({ id: "f1", name: "notes.txt", content: "hello world", truncated: false });
    expect(result.isError).toBeFalsy();
  });

  it("reads by name (case-insensitive lookup)", async () => {
    mocks.listFiles.mockResolvedValue([{ id: "f9", name: "Lectures.txt", mimeType: "text/plain" }]);
    mocks.getFileContent.mockResolvedValue({ content: "study notes", truncated: false });

    const result = await callTool("read_file", { name: "lectures.txt" });

    expect(mocks.getFileContent).toHaveBeenCalledWith("f9", "text/plain");
    expect(result.structuredContent.content).toBe("study notes");
  });

  it("returns isError when the name does not exist", async () => {
    mocks.listFiles.mockResolvedValue([{ id: "f9", name: "Lectures.txt", mimeType: "text/plain" }]);

    const result = await callTool("read_file", { name: "missing.txt" });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('No file named "missing.txt"');
  });

  it("rejects providing both id and name", async () => {
    const res = await mcpHandler(
      mcpCall(toolCall("read_file", { fileId: "f1", name: "x.txt" })),
      { DB: noDb, GOOGLE_CLIENT_SECRET: "{}" } as never,
      noCtx,
    );
    const body = await res.json();
    expect(body.result).toBeDefined();
    expect(body.result.isError).toBe(true);
    expect(mocks.getFileMeta).not.toHaveBeenCalled();
    expect(mocks.getRootFolderId).not.toHaveBeenCalled();
  });

  it("passes the truncated flag through", async () => {
    mocks.getFileMeta.mockResolvedValue({ id: "f1", name: "big.txt", mimeType: "text/plain" });
    mocks.getFileContent.mockResolvedValue({
      content: "lots of text\n…[truncated at 256KB]…",
      truncated: true,
    });

    const result = await callTool("read_file", { fileId: "f1" });

    expect(result.structuredContent.truncated).toBe(true);
    expect(result.content[0].text).toContain("truncated");
  });
});
