// Prints a throwaway GitHub App private key line for .dev.vars, for the local
// stub only (worker/dev/stubGitHub.ts never checks the signature). Generated
// fresh each time so no key is ever committed.
import { generateKeyPairSync } from "node:crypto";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
process.stdout.write(`GITHUB_APP_PRIVATE_KEY="${privateKey.trim().replace(/\n/g, "\\n")}"\n`);
