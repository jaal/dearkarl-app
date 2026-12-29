// Starts the app for end-to-end tests: its own port (5180, or E2E_PORT), its own empty
// local D1, and the Google/Elastic stub. Never touches the normal dev server
// (5173) or its data. Run by Playwright's webServer (playwright.config.ts).
import { spawn, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

// E2E_PORT lets two checkouts run e2e at once without killing each other's server.
const PORT = Number(process.env.E2E_PORT || 5180);
const STATE = ".wrangler/e2e-state";

// Fake credentials only (from the tracked example), pointed at this port.
writeFileSync(
  ".dev.vars.e2e",
  readFileSync(".dev.vars.example", "utf8").replaceAll("localhost:5173", `localhost:${PORT}`) +
    // A throwaway GitHub App key, made fresh per run (the stub never checks it).
    `GITHUB_APP_PRIVATE_KEY="${generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    })
      .privateKey.trim()
      .replace(/\n/g, "\\n")}"\n` +
    // The app reviewer's password login, switched on for one made-up account
    // (worker/api/reviewerLogin.ts; e2e/oauth.spec.ts signs it up).
    `REVIEWER_LOGIN="reviewer@e2e.example ${createHash("sha256").update("e2e-reviewer-password").digest("hex")}"\n`,
);
rmSync(STATE, { recursive: true, force: true });
// `shell: true` so Node can run the extension-less `pnpm` shim on Windows
// (a `pnpm`/`pnpm.cmd` in PATH isn't a real executable Node can spawnSync).
// The args are fixed literals, so there is no injection surface.
execFileSync(
  "pnpm",
  ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", STATE],
  { stdio: ["ignore", "ignore", "inherit"], shell: true },
);

const vite = spawn("pnpm", ["exec", "vite", "--port", String(PORT), "--strictPort"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, DK_E2E: "1", CLOUDFLARE_ENV: "e2e" },
});
const stop = () => vite.kill("SIGTERM");
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
vite.on("exit", (code) => process.exit(code ?? 0));
