#!/usr/bin/env node
// The DearKarl GitHub App (decisions/0016), without a secret ever passing
// through a chat, a file or a terminal echo (NN 5.3).
//
//   node scripts/github-app.mjs create [owner-org]
//     Opens GitHub's "create App from manifest" page with the settings below
//     filled in. You click "Create GitHub App"; GitHub sends this script a
//     one-time code, and the App's id, client id/secret and private key go
//     straight into the macOS Keychain (service "dearkarl-github-app").
//     Without owner-org the App belongs to your personal account.
//
//   node scripts/github-app.mjs push
//     Copies them from the Keychain into the deployed worker's secrets with
//     `wrangler secret put` (stdin, never argv). Run this only when GitHub may
//     go live: the moment all five are set, the button appears for everyone.
//     The privacy notice and terms must name GitHub first.
import { createServer } from "node:http";
import { createPrivateKey, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";

const SERVICE = "dearkarl-github-app";
const PORT = 8765;
const NAMES = ["GITHUB_APP_ID", "GITHUB_APP_CLIENT_ID", "GITHUB_APP_CLIENT_SECRET", "GITHUB_APP_PRIVATE_KEY", "GITHUB_APP_SLUG"];

const manifest = {
  name: "DearKarl",
  url: "https://dearkarl.com",
  description: "Saves the emails you forward to your DearKarl address into one private repo you pick.",
  hook_attributes: { url: "https://dearkarl.com/api/github/webhook", active: false },
  redirect_url: `http://localhost:${PORT}/done`,
  callback_urls: ["https://dearkarl.com/api/github/callback"],
  request_oauth_on_install: true,
  public: true,
  default_permissions: { contents: "write", metadata: "read", emails: "read" },
  default_events: [],
};

function keychainSet(name, value) {
  // -U updates an existing item. The value is an argument to `security`,
  // visible to local process listings for a moment; it never reaches a
  // terminal, a file or a log.
  const r = spawnSync("security", ["add-generic-password", "-U", "-a", name, "-s", SERVICE, "-w", value]);
  if (r.status !== 0) throw new Error(`Keychain: could not store ${name}`);
}

function keychainGet(name) {
  const r = spawnSync("security", ["find-generic-password", "-a", name, "-s", SERVICE, "-w"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`Keychain: ${name} not found — run "create" first`);
  const out = r.stdout.replace(/\n$/, "");
  // `security -w` prints a value that contains a newline (the private key)
  // as hex instead of text. Decode it, or the worker gets a hex string.
  if (/^([0-9a-f]{2})+$/.test(out)) {
    const text = Buffer.from(out, "hex").toString("utf8");
    if (text.startsWith("-----BEGIN")) return text;
  }
  return out;
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function create(org) {
  const state = randomBytes(16).toString("hex");
  const target = org
    ? `https://github.com/organizations/${encodeURIComponent(org)}/settings/apps/new?state=${state}`
    : `https://github.com/settings/apps/new?state=${state}`;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><meta charset="utf-8"><title>DearKarl GitHub App</title>
<form method="post" action="${esc(target)}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifest))}">
<p>Opening GitHub… <button>Continue</button></p></form><script>document.forms[0].submit()</script>`);
      return;
    }
    if (url.pathname !== "/done") {
      res.writeHead(404).end();
      return;
    }
    const code = url.searchParams.get("code");
    if (!code || url.searchParams.get("state") !== state) {
      res.writeHead(400).end("State mismatch: start again.");
      return;
    }
    try {
      const r = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`, {
        method: "POST",
        headers: { Accept: "application/vnd.github+json", "User-Agent": "dearkarl-setup" },
      });
      if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
      const app = await r.json();
      // GitHub hands out PKCS#1; the worker imports PKCS#8.
      const pkcs8 = createPrivateKey(app.pem).export({ type: "pkcs8", format: "pem" }).toString();
      keychainSet("GITHUB_APP_ID", String(app.id));
      keychainSet("GITHUB_APP_CLIENT_ID", app.client_id);
      keychainSet("GITHUB_APP_CLIENT_SECRET", app.client_secret);
      keychainSet("GITHUB_APP_PRIVATE_KEY", pkcs8);
      keychainSet("GITHUB_APP_SLUG", app.slug);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<p>Done. The App <b>${esc(app.slug)}</b> exists and its keys are in your Keychain. You can close this tab.</p>`);
      console.log(`Created GitHub App "${app.slug}" (id ${app.id}), owner ${app.owner?.login}.`);
      console.log(`Secrets stored in the Keychain under "${SERVICE}". Nothing was printed or written to disk.`);
      console.log(`Settings: https://github.com/${org ? `organizations/${org}/` : ""}settings/apps/${app.slug}`);
    } catch (e) {
      res.writeHead(500).end("Failed; see the terminal.");
      console.error(`Failed: ${e.message}`);
      process.exitCode = 1;
    }
    server.close();
  });

  server.listen(PORT, "127.0.0.1", () => {
    console.log(`Opening the browser. Owner: ${org ?? "your personal account"}.`);
    console.log("On GitHub: check the name is free (else edit it there), then click Create GitHub App.");
    spawnSync("open", [`http://localhost:${PORT}/`]);
  });
}

function push() {
  for (const name of NAMES) {
    const value = keychainGet(name);
    const r = spawnSync("pnpm", ["exec", "wrangler", "secret", "put", name], {
      input: value,
      stdio: ["pipe", "inherit", "inherit"],
    });
    if (r.status !== 0) throw new Error(`wrangler secret put ${name} failed`);
  }
  console.log("All five GitHub secrets are on the worker. GitHub sign-in is live.");
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "create") await create(arg);
else if (cmd === "push") push();
else {
  console.log("Usage: node scripts/github-app.mjs create [owner-org] | push");
  process.exitCode = 1;
}
