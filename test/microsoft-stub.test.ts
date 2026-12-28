import { describe, expect, it } from "vitest";
import {
  fakeMicrosoft,
  stubMicrosoftPage,
  microsoftStateFor,
  microsoftDashboard,
} from "../worker/dev/stubMicrosoft";

const req = (url: string, init?: RequestInit) => new Request(url, init);

/** The fake API, reached through the wrapped fetch like the product does. */
function api(url: string, init?: RequestInit) {
  return fakeMicrosoft(new URL(url), init);
}

let n = 0;
const fresh = () => `user${++n}@example.com`;
/** Complete a consent round trip for a fresh account; returns its tokens. */
async function makeAccount(email: string): Promise<{ at: string; rt: string }> {
  const res = await api("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
    method: "POST",
    body: new URLSearchParams({ code: `msftstub:${email}`, grant_type: "authorization_code" }),
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { at: String(body.access_token), rt: String(body.refresh_token) };
}
const bearer = (at: string, extra: Record<string, string> = {}) => ({
  Authorization: `Bearer ${at}`,
  ...extra,
});
/** Create the dearkarl folder for an account (what MicrosoftStore does on first save). */
async function createFolder(at: string) {
  await api("https://graph.microsoft.com/v1.0/me/drive/special/approot/children", {
    method: "POST",
    headers: bearer(at, { "Content-Type": "application/json" }),
    body: JSON.stringify({ name: "dearkarl", folder: {} }),
  });
}

describe("Microsoft stub: authorize flow", () => {
  it("serves a fake consent page under /common/oauth2/v2.0/authorize", async () => {
    const url = new URL(
      "http://localhost:5173/api/stub/microsoft/common/oauth2/v2.0/authorize?redirect_uri=...&state=abc",
    );
    const res = await stubMicrosoftPage(req(url.href), url);
    expect(res?.status).toBe(200);
    const text = await res!.text();
    expect(text).toMatch(/LOCAL STUB/);
    expect(text).toMatch(/Allow DearKarl/);
  });

  it("an allow decision redirects back with a tradeable code carrying the email", async () => {
    const url = new URL(
      "http://localhost:5173/api/stub/microsoft/common/oauth2/v2.0/decide?decision=allow&email=ania%40example.com&state=n1&redirect_uri=http%3A%2F%2Flocalhost%3A5173%2Fapi%2Fmicrosoft%2Fcallback",
    );
    const res = await stubMicrosoftPage(req(url.href), url);
    expect(res?.status).toBe(302);
    const loc = new URL(res!.headers.get("Location")!);
    expect(loc.searchParams.get("code")).toBe("msftstub:ania@example.com");
    expect(loc.searchParams.get("state")).toBe("n1");
  });

  it("a deny decision sets error=access_denied", async () => {
    const url = new URL("http://localhost:5173/api/stub/microsoft/common/oauth2/v2.0/decide?decision=deny&state=n1");
    const res = await stubMicrosoftPage(req(url.href), url);
    expect(res?.status).toBe(302);
    const loc = new URL(res!.headers.get("Location")!);
    expect(loc.searchParams.get("error")).toBe("access_denied");
  });
});

describe("Microsoft stub: token exchange", () => {
  it("trades a code for access + refresh tokens with the write scope", async () => {
    const { at, rt } = await makeAccount(fresh());
    expect(at).toMatch(/^stub-msftat\./);
    expect(rt).toMatch(/^stub-msftrt\./);
  });

  it("rejects a bad code", async () => {
    const res = await api("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
      method: "POST",
      body: new URLSearchParams({ code: "nope", grant_type: "authorization_code" }),
    });
    expect(res.status).toBe(400);
  });

  it("refreshes a valid refresh token; a revoked grant is refused", async () => {
    const email = fresh();
    const { rt } = await makeAccount(email);
    const refresh = () =>
      api("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
        method: "POST",
        body: new URLSearchParams({ refresh_token: rt, grant_type: "refresh_token" }),
      });
    expect((await refresh()).status).toBe(200);

    // Revoke also revokes the grant: refresh now fails (matches real Microsoft).
    await api("https://login.microsoftonline.com/common/oauth2/v2.0/revoke", {
      method: "POST",
      headers: bearer(rt),
      body: new URLSearchParams({ token: rt }),
    });
    expect((await refresh()).status).toBe(400);
  });
});

describe("Microsoft stub: Graph API", () => {
  it("creates the app folder once, then reports 409 as already-there", async () => {
    const email = fresh();
    const { at } = await makeAccount(email);
    const create = () =>
      api("https://graph.microsoft.com/v1.0/me/drive/special/approot/children", {
        method: "POST",
        headers: bearer(at, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: "dearkarl", folder: {} }),
      });
    expect((await create()).status).toBe(200);
    expect((await create()).status).toBe(409);
  });

  it("lists an empty folder, then files after an upload", async () => {
    const email = fresh();
    const { at } = await makeAccount(email);
    await createFolder(at);
    const list = () =>
      api("https://graph.microsoft.com/v1.0/me/drive/special/approot:/dearkarl:/children", {
        method: "GET",
        headers: bearer(at),
      });
    expect(((await (await list()).json()) as { value: unknown[] }).value).toHaveLength(0);

    await api("https://graph.microsoft.com/v1.0/me/drive/special/approot:/dearkarl/2026-12-02-10-04-05-hi.md:", {
      method: "PUT",
      headers: bearer(at, { "Content-Type": "text/markdown" }),
      body: "body",
    });
    const value = ((await (await list()).json()) as { value: Array<{ name: string }> }).value;
    expect(value).toHaveLength(1);
    expect(value[0].name).toBe("2026-12-02-10-04-05-hi.md");
  });

  it("downloads a file that was uploaded", async () => {
    const email = fresh();
    const { at } = await makeAccount(email);
    await createFolder(at);
    await api("https://graph.microsoft.com/v1.0/me/drive/special/approot:/dearkarl/x.md:", {
      method: "PUT",
      headers: bearer(at, { "Content-Type": "text/markdown" }),
      body: "hello",
    });
    const dl = await api("https://graph.microsoft.com/v1.0/me/drive/special/approot:/dearkarl:/x.md:/content", {
      method: "GET",
      headers: bearer(at),
    });
    expect(await dl.text()).toBe("hello");
  });
});

describe("Microsoft stub: e2e controls", () => {
  it("state reflects the account; expire/restore flips it", async () => {
    const email = fresh();
    await makeAccount(email);
    const { at } = await makeAccount(email); // already exists, same email
    await createFolder(at);
    await api("https://graph.microsoft.com/v1.0/me/drive/special/approot:/dearkarl/x.md:", {
      method: "PUT",
      headers: bearer(at, { "Content-Type": "text/markdown" }),
      body: "hello",
    });
    let s = microsoftStateFor(email);
    expect(s?.connected).toBe(true);
    expect(s?.files).toHaveLength(1);

    const flip = async (action: string) => {
      const url = new URL(`http://localhost:5173/api/stub/microsoft/${action}`);
      const res = await stubMicrosoftPage(
        req(url.href, { method: "POST", body: new URLSearchParams({ email }) }),
        url,
      );
      expect(res?.status).toBe(200);
    };
    await flip("expire");
    expect(microsoftStateFor(email)?.connected).toBe(false);
    await flip("restore");
    expect(microsoftStateFor(email)?.connected).toBe(true);
  });

  it("renders a dashboard that names the account", () => {
    const html = microsoftDashboard();
    expect(html).toMatch(/@example\.com/);
  });
});
