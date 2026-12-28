import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import GoogleToken from "../google/token";
import UsersDB, { UserTableRow } from "../db";
import { type Store, StoreRefusedError, isStoreAuthError, openStore, providerOf } from "../storage";
import { APP_URL, SITE_ORIGIN } from "../../shared/urls";
import { Analytics, noAnalytics } from "../analytics";

/** Thrown when Karl has no way into the user's storage: they must reconnect. */
export class ReauthNeededError extends Error {
  constructor() {
    super("Storage re-authorization required");
    this.name = "ReauthNeededError";
  }
}

const REAUTH_MESSAGE = {
  gdrive:
    "Google Drive re-authorization required. Log in at " +
    `${APP_URL} to refresh your Google access, then retry.`,
  github:
    "DearKarl can no longer read your GitHub repo. Connect GitHub again at " +
    `${APP_URL}, then retry.`,
  dropbox:
    "DearKarl can no longer read your Dropbox. Connect Dropbox again at " +
    `${APP_URL}, then retry.`,
  microsoft:
    "DearKarl can no longer read your OneDrive. Connect Microsoft again at " +
    `${APP_URL}, then retry.`,
};

const WHERE = {
  gdrive: { place: "DearKarl folder in Google Drive (the dearkarl folder)", label: "Drive" },
  github: { place: "DearKarl GitHub repo (its inbox folder)", label: "GitHub" },
  dropbox: { place: "DearKarl folder in your Dropbox app folder", label: "Dropbox" },
  microsoft: { place: "DearKarl folder in your OneDrive app folder", label: "OneDrive" },
};

type Deps = {
  user: UserTableRow;
  client: GoogleToken;
  db: Env["DB"];
  /** Worker env, for the GitHub App secrets. */
  env?: unknown;
  analytics?: Analytics;
};

function storeErrorResult(e: unknown, provider: "gdrive" | "github" | "dropbox" | "microsoft") {
  const isAuth = isStoreAuthError(e) || e instanceof ReauthNeededError;
  const text = isAuth
    ? REAUTH_MESSAGE[provider]
    : e instanceof StoreRefusedError
      ? "Your DearKarl GitHub repo is public, so DearKarl will not use it. Make it private, or pick a private repo at " +
        `${APP_URL}.`
      : `${WHERE[provider].label} error: ${(e as Error)?.message ?? e}`;
  return { isError: true, content: [{ type: "text" as const, text }] };
}

/**
 * Build a read-only MCP server bound to one authenticated user. Every request
 * is served by a fresh instance built in `mcpHandler` — a new server + new
 * transport per HTTP request (stateless mode).
 */
export function createMcpServer(deps: Deps): McpServer {
  const { user, client, db } = deps;
  const analytics = deps.analytics ?? noAnalytics;
  const tool = (name: "list_files" | "read_file") => ({
    ok: () => analytics.account(user.email, "mcp_call", { tool: name, outcome: "ok" }),
    failed: (e: unknown) =>
      analytics.account(user.email, "mcp_call", {
        tool: name,
        outcome: "error",
        error_class:
          isStoreAuthError(e) || e instanceof ReauthNeededError ? "drive_auth" : "drive_error",
      }),
  });
  const server = new McpServer({
    name: "dear-karl",
    title: "DearKarl",
    version: "0.1.0",
    websiteUrl: SITE_ORIGIN,
    // Shown by clients (claude.ai, the directory portal) next to the server.
    icons: [{ src: `${SITE_ORIGIN}/icon.png`, mimeType: "image/png", sizes: ["512x512"] }],
  });

  const provider = providerOf(user);
  const driveErrorResult = (e: unknown) => storeErrorResult(e, provider);

  /** This user's storage, refreshing their access token if needed. */
  async function store(): Promise<Store> {
    const s = await openStore(user, { env: deps.env, google: client, db: new UsersDB(db) });
    if (!s) throw new ReauthNeededError();
    return s;
  }

  server.registerTool(
    "list_files",
    {
      title: "List Saved Files",
      description:
        `List the files saved to the user's ${WHERE[provider].place}. Returns file metadata (id, name, mimeType, ` +
        "size, modifiedTime) without contents. Use the returned file id or " +
        "name with read_file to get the contents. To see only what arrived since an " +
        "earlier check, pass `since`: the newest modifiedTime you saw then. Files at " +
        "exactly that time are included again, so skip ids you have already read.",
      inputSchema: z.object({
        since: z
          .string()
          .optional()
          .describe(
            "ISO 8601 timestamp, e.g. 2026-12-06T15:00:00Z. Only files modified at or after it are listed.",
          ),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      // Checked here, not in the schema: a bad value should come back as a
      // message the model can act on, not a protocol error.
      const since = args?.since === undefined ? undefined : Date.parse(args.since);
      if (since !== undefined && Number.isNaN(since)) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "since must be an ISO 8601 timestamp, such as 2026-12-06T15:00:00Z.",
            },
          ],
        };
      }
      try {
        const all = await (await store()).list();
        // >= rather than >: two mails can share a timestamp (GitHub file names
        // carry whole seconds), and a repeat is cheaper than a lost mail. A
        // file with no known time is always listed, for the same reason.
        const files =
          since === undefined
            ? all
            : all.filter((f) => f.modifiedTime === null || Date.parse(f.modifiedTime) >= since);
        tool("list_files").ok();
        return {
          content: [{ type: "text" as const, text: JSON.stringify(files, null, 2) }],
          // Object-shaped on purpose: the 2025 wire requires structuredContent
          // to be an object (an array would be auto-wrapped in {result: …}).
          structuredContent: { files },
        };
      } catch (e) {
        tool("list_files").failed(e);
        return driveErrorResult(e);
      }
    },
  );

  server.registerTool(
    "read_file",
    {
      title: "Read File Contents",
      description:
        `Read the text contents of a file saved in the user's ${WHERE[provider].place}. Provide exactly one of fileId (the id returned ` +
        "by list_files) or name (the file name). Contents are capped at " +
        "256 KB.",
      inputSchema: z
        .object({
          fileId: z.string().optional(),
          name: z.string().optional(),
        })
        .refine((a) => (a.fileId !== undefined) !== (a.name !== undefined), {
          message: "Provide exactly one of fileId or name",
        }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      // Enforced again here: .refine constraints do not survive the JSON-Schema
      // conversion the wire validation uses, so this is the authoritative check.
      if ((args.fileId === undefined) === (args.name === undefined)) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: "Provide exactly one of fileId or name.",
            },
          ],
        };
      }

      try {
        const s = await store();

        let fileId = args.fileId;
        let meta: { id: string; name: string; mimeType: string } | null = null;
        if (args.name !== undefined) {
          const files = await s.list();
          const match = files.find(
            (f) => f.name.toLowerCase() === (args.name ?? "").toLowerCase(),
          );
          if (!match) {
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `No file named "${args.name}" found in your DearKarl folder. Use list_files to see available files.`,
                },
              ],
            };
          }
          fileId = match.id;
          meta = { id: match.id, name: match.name, mimeType: match.mimeType };
        }

        if (!fileId) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: "No matching file found." }],
          };
        }

        const fileMeta = meta ?? (await s.meta(fileId));
        const { content, truncated } = await s.read(fileId, fileMeta.mimeType);
        tool("read_file").ok();
        return {
          content: [{ type: "text" as const, text: content }],
          structuredContent: {
            id: fileMeta.id,
            name: fileMeta.name,
            mimeType: fileMeta.mimeType,
            truncated,
            content,
          },
        };
      } catch (e) {
        tool("read_file").failed(e);
        return driveErrorResult(e);
      }
    },
  );

  return server;
}
