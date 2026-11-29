import { afterEach, describe, expect, it, vi } from "vitest";
import { notifyNewAccount } from "../worker/api/welcome";
import { welcomeEmail } from "../worker/api/messages";

const env = { ELASTIC_SECRET: JSON.stringify({ apiKey: "k", username: "karl@mail.dearkarl.com" }) };
const account = { email: "ann@example.com", login: "claude-ann-abc123", buildNotes: false };

const sent = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

afterEach(() => vi.unstubAllGlobals());

describe("welcome mail copy", () => {
  it("points to My account and names the Google address, escaped", () => {
    const m = welcomeEmail({ userEmail: "<b>@x", buildNotes: false });
    expect(m.subject).toBe("Your DearKarl account is ready");
    expect(m.html).toContain('href="https://dearkarl.com/app"');
    expect(m.html).toContain("&lt;b&gt;@x");
    expect(m.html).not.toContain("<b>@x");
    expect(m.html).toContain("6912215667");
  });
});

describe("welcome mail and build notes", () => {
  it("points to the switch only for those who left the box unticked", () => {
    expect(welcomeEmail({ userEmail: "a@b.c", buildNotes: false }).html).toContain("build notes");
    expect(welcomeEmail({ userEmail: "a@b.c", buildNotes: true }).html).not.toContain("build notes");
  });
});

describe("notifyNewAccount", () => {
  it("mails the user and the operator", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await notifyNewAccount(env, account);

    const [welcome, notice] = sent(fetchMock);
    expect(welcome.Recipients.To).toEqual(["ann@example.com"]);
    // The Karl address never goes out by mail, to the user or the operator.
    expect(welcome.Content.Body[0].Content).not.toContain("claude-ann-abc123");
    expect(notice.Content.Body[0].Content).not.toContain("claude-ann-abc123");
    expect(notice.Recipients.To).toEqual(["hi@dearkarl.com"]);
    expect(notice.Content.Subject).toBe("[DearKarl] New account: ann@example.com");
  });

  it("tells the operator whether the build-notes box was ticked", async () => {
    for (const buildNotes of [true, false]) {
      const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
      vi.stubGlobal("fetch", fetchMock);
      await notifyNewAccount(env, { ...account, buildNotes });
      expect(sent(fetchMock)[1].Content.Body[0].Content).toContain(
        `Build notes (marketing): ${buildNotes ? "yes" : "no"}`,
      );
    }
  });

  it("uses DIAGNOSTIC_EMAIL for the operator note when set", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await notifyNewAccount({ ...env, DIAGNOSTIC_EMAIL: "ops@example.com" }, account);
    expect(sent(fetchMock)[1].Recipients.To).toEqual(["ops@example.com"]);
  });

  it("still tells the operator when the welcome mail fails, and never throws", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 500 }))
      .mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(notifyNewAccount(env, account)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
