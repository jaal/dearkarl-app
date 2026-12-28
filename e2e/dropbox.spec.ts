import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FIRST_SAVED, WELCOME, mailTo, mcpTool, newEmail, sendToKarl, signUp } from "./helpers";

// Phase 9: Dropbox as sign-in and storage. Dropbox is the local stub in
// worker/dev/stubDropbox.ts; everything on our side is the real code.

type DbxState = {
  connected: boolean;
  folder: string | null;
  files: { path: string; content: string }[];
} | null;

async function dbxState(request: APIRequestContext, email: string): Promise<DbxState> {
  const res = await request.get(`/api/stub/state?email=${encodeURIComponent(email)}`);
  return (await res.json()).dropbox;
}

/** On the stub's Dropbox consent page: pick the email, Allow or Cancel. */
async function dropboxConsent(page: Page, email: string, allow = true) {
  await expect(page).toHaveURL(/\/api\/stub\/dropbox\/oauth2\/authorize/);
  await page.getByLabel("Dropbox account email").fill(email);
  await page.getByRole("button", { name: allow ? "Allow" : "Cancel" }).click();
}

/**
 * Sign-up with Dropbox through onboarding to the account page. Dropbox has no
 * install hop (unlike GitHub), so the callback is a single pass.
 */
async function signUpDropbox(page: Page, email: string) {
  await page.goto("/app");
  await page.getByRole("checkbox", { name: /I accept the Terms of use/ }).check();
  await page.getByRole("button", { name: "Continue with Dropbox" }).click();
  await dropboxConsent(page, email);

  await expect(page.getByRole("heading", { name: "This is your address" })).toBeVisible();
  const address = (await page.locator("code.address").innerText()).trim();
  await page.getByRole("button", { name: "Next: connect Claude Code" }).click();
  await page.getByRole("button", { name: "Generate my token" }).click();
  const line = page.locator("code.mono", { hasText: "claude mcp add" });
  const token = /Bearer ([^"\s]+)/.exec(await line.innerText())![1];
  await page.getByRole("button", { name: "Next: check for new mail" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  return { address, token };
}

test.describe("9. Dropbox", () => {
  test("signs up with Dropbox, mail lands in dearkarl/, Claude reads it", async ({ page, request }) => {
    const email = newEmail();
    const { address, token } = await signUpDropbox(page, email);

    await expect(page.getByText("Connected — mail is landing in your Dropbox folder.")).toBeVisible();
    const welcome = await mailTo(request, email, WELCOME);
    expect(welcome.html).toContain("the dearkarl folder on your Dropbox");

    await sendToKarl(request, { from: email, to: address, subject: "Bakery receipt", body: "Two loaves." });
    const first = await mailTo(request, email, FIRST_SAVED);
    expect(first.html).toContain("the dearkarl folder on your Dropbox");

    const db = await dbxState(request, email);
    expect(db?.folder).toBe("dearkarl");
    expect(db?.files).toHaveLength(1);
    expect(db!.files[0].path).toMatch(/^\/dearkarl\/\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-bakery-receipt\.md$/);
    // The Dropbox store saves the raw markdown, with no GitHub/Drive banner.
    expect(db!.files[0].content).toContain("Two loaves.");
    // The secret address never goes into the file.
    expect(db!.files[0].content).not.toContain(address);

    const listed = await mcpTool(request, token, "list_files");
    expect(listed).toContain("bakery-receipt");
    const read = await mcpTool(request, token, "read_file", { fileId: db!.files[0].path });
    expect(read).toContain("Two loaves.");
  });

  test("cancelling the Dropbox consent screen makes no account", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("checkbox", { name: /I accept the Terms of use/ }).check();
    await page.getByRole("button", { name: "Continue with Dropbox" }).click();
    await dropboxConsent(page, newEmail(), false);
    await expect(page.getByText("Dropbox sign-in was cancelled. Nothing was changed.")).toBeVisible();
    // No session was created.
    expect((await page.request.get("/api/active")).ok()).toBe(false);
  });

  test("a Google account moves to Dropbox from the account page", async ({ page, request }) => {
    // Reuse the Google sign-up helper for the "existing" account.
    const { email, address } = await signUp(page);
    // The "Connect Dropbox" link lives in the Storage row on the account page.
    await page.getByRole("link", { name: "Connect Dropbox" }).click();
    await dropboxConsent(page, email);
    await expect(page.getByText("Dropbox connected. Karl now saves your mail to the dearkarl folder.")).toBeVisible();
    await expect(page.getByText("Connected — mail is landing in your Dropbox folder.")).toBeVisible();

    await sendToKarl(request, { from: email, to: address, subject: "To the folder" });
    await expect.poll(async () => (await dbxState(request, email))?.files.length).toBe(1);
  });

  test("a revoked Dropbox grant saves nothing and tells the user to reconnect", async ({ page, request }) => {
    const email = newEmail();
    const { address } = await signUpDropbox(page, email);

    // Revoke the grant server-side (as if the user removed DearKarl's access).
    await request.post("/api/stub/dropbox/expire", { form: { email } });
    // The still-locally-valid access token short-circuits the page check, so the
    // real signal is the save: it 401s, and Karl sends the user a reconnect mail.
    await sendToKarl(request, { from: email, to: address, subject: "Not saved" });
    await mailTo(request, email, /reconnect Dropbox/i);
    expect((await dbxState(request, email))?.files).toEqual([]);
  });
});
