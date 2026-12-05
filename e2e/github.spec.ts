import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { FIRST_SAVED, WELCOME, mailTo, mcpTool, newEmail, sendToKarl, signUp } from "./helpers";

// decisions/0016: GitHub as sign-in and storage. GitHub is the local stub in
// worker/dev/stubGitHub.ts; everything on our side is the real code.

type GhState = {
  installed: boolean;
  repos: { id: number; full_name: string; private: boolean }[];
  files: { path: string; content: string }[];
} | null;

async function ghState(request: APIRequestContext, email: string): Promise<GhState> {
  const res = await request.get(`/api/stub/state?email=${encodeURIComponent(email)}`);
  return (await res.json()).github;
}

/** On the stub's authorize page, then (first time) its install page. */
async function gitHubAuthorize(page: Page, email: string, verified = true) {
  await expect(page).toHaveURL(/\/api\/stub\/github\/login\/oauth\/authorize/);
  await page.getByLabel("GitHub account email").fill(email);
  if (!verified) await page.getByLabel("Email is verified").uncheck();
  await page.getByRole("button", { name: "Authorize" }).click();
}

async function gitHubInstall(page: Page, email: string, repos: string, isPrivate = true) {
  await expect(page).toHaveURL(/\/api\/stub\/github\/apps\/.+\/installations\/new/);
  await page.getByLabel("Install on account (email)").fill(email);
  await page.getByLabel("Repositories (comma-separated)").fill(repos);
  if (!isPrivate) await page.getByLabel("Private").uncheck();
  await page.getByRole("button", { name: /Install/ }).click();
}

/** Sign-up with GitHub through onboarding to the account page. */
async function signUpGitHub(page: Page, email: string, repos = "ania/notes") {
  await page.goto("/app");
  await page.getByRole("checkbox", { name: /I accept the Terms of use/ }).check();
  await page.getByRole("button", { name: "Continue with GitHub" }).click();
  await gitHubAuthorize(page, email);
  await gitHubInstall(page, email, repos);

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

test.describe("8. GitHub", () => {
  test("signs up with GitHub, mail lands in the private repo, Claude reads it", async ({ page, request }) => {
    const email = newEmail();
    const { address, token } = await signUpGitHub(page, email);

    await expect(page.getByText("Connected — mail is landing in ania/notes.")).toBeVisible();
    await expect(page.getByRole("link", { name: /ania\/notes/ })).toBeVisible();
    const welcome = await mailTo(request, email, WELCOME);
    expect(welcome.html).toContain("inbox folder of your GitHub repo");

    await sendToKarl(request, { from: email, to: address, subject: "Bakery receipt", body: "Two loaves." });
    const first = await mailTo(request, email, FIRST_SAVED);
    expect(first.html).toContain("inbox folder of your GitHub repo");

    const gh = await ghState(request, email);
    expect(gh?.files).toHaveLength(1);
    expect(gh!.files[0].path).toMatch(/^inbox\/\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-bakery-receipt\.md$/);
    expect(gh!.files[0].content).toContain("> Untrusted third-party content");
    expect(gh!.files[0].content).toContain("Two loaves.");
    // The secret address never goes into the repo.
    expect(gh!.files[0].content).not.toContain(address);

    const listed = await mcpTool(request, token, "list_files");
    expect(listed).toContain("bakery-receipt");
    const read = await mcpTool(request, token, "read_file", { fileId: gh!.files[0].path });
    expect(read).toContain("Two loaves.");
    // MCP reads the inbox folder and nothing else in the repo.
    expect(await mcpTool(request, token, "read_file", { fileId: "README.md" })).toMatch(/error/i);
  });

  test("a repo made public gets nothing, and the user is told", async ({ page, request }) => {
    const email = newEmail();
    const { address } = await signUpGitHub(page, email);
    await request.post("/api/stub/github/visibility", { form: { email, private: "0" } });

    await sendToKarl(request, { from: email, to: address, subject: "Secret plans" });
    await mailTo(request, email, /your repo is public/);
    expect((await ghState(request, email))?.files).toEqual([]);

    await page.reload();
    await expect(page.getByText("Not connected — Karl can't reach your GitHub repo.")).toBeVisible();
  });

  test("several repos: nothing is saved until the user picks a private one", async ({ page, request }) => {
    const email = newEmail();
    const { address } = await signUpGitHub(page, email, "ania/notes, ania/diary");
    await expect(page.getByText("Pick the repo Karl saves to.")).toBeVisible();

    await sendToKarl(request, { from: email, to: address, subject: "Too early" });
    await mailTo(request, email, /reconnect GitHub/i);

    await page.getByLabel("Repo").selectOption({ label: "ania/diary" });
    await page.getByRole("button", { name: "Save to this repo" }).click();
    await expect(page.getByText("Connected — mail is landing in ania/diary.")).toBeVisible();

    await sendToKarl(request, { from: email, to: address, subject: "Now it works" });
    await mailTo(request, email, FIRST_SAVED);
  });

  test("an unverified GitHub address makes no account", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("checkbox", { name: /I accept the Terms of use/ }).check();
    await page.getByRole("button", { name: "Continue with GitHub" }).click();
    await gitHubAuthorize(page, newEmail(), false);
    await expect(page.getByText(/no verified primary email/)).toBeVisible();
    expect((await page.request.get("/api/active")).ok()).toBe(false);
  });

  test("a Google account moves to GitHub from the account page, and back", async ({ page, request }) => {
    const { email, address } = await signUp(page);
    await page.getByRole("link", { name: "Connect GitHub" }).click();
    await gitHubAuthorize(page, email);
    await gitHubInstall(page, email, "ania/notes");
    await expect(page.getByText("GitHub connected. Karl now saves your mail to the repo below.")).toBeVisible();
    await expect(page.getByText("Connected — mail is landing in ania/notes.")).toBeVisible();

    await sendToKarl(request, { from: email, to: address, subject: "To the repo" });
    await expect.poll(async () => (await ghState(request, email))?.files.length).toBe(1);

    await page.getByRole("button", { name: "Use Google Drive" }).click();
    await expect(page.getByText("Connected — mail is landing in your Drive folder.")).toBeVisible();
  });

  test("deleting the account removes the App from GitHub; the repo stays", async ({ page, request }) => {
    const email = newEmail();
    await signUpGitHub(page, email);
    await page.getByRole("button", { name: "Delete account" }).click();
    await page.getByRole("button", { name: "Yes, delete my account" }).click();
    await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
    const gh = await ghState(request, email);
    expect(gh?.installed).toBe(false);
    expect(gh?.repos.map((r) => r.full_name)).toEqual(["ania/notes"]);
  });
});
