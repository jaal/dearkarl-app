import { describe, expect, it } from "vitest";
import {
  fakeDropbox,
  stubDropboxPage,
  dropboxStateFor,
  dropboxDashboard,
} from "../worker/dev/stubDropbox";

const req = (url: string, init?: RequestInit) => new Request(url, init);

/** The fake API, reached through the wrapped fetch like the product does. */
function api(url: string, init?: RequestInit) {
  return fakeDropbox(new URL(url), init);
}

let n = 0;
const fresh = () => `user${++n}@example.com`;
const b64 = (s: string) => btoa(s);
/** Complete a consent round trip for a fresh account; returns its token. */
async function makeAccount(email: string): Promise<{ at: string; rt: string }> {
  const res = await api("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({ code: `dbxstub:${email}`, grant_type: "authorization_code" }),
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { at: String(body.access_token), rt: String(body.refresh_token) };
}
const bearer = (at: string, extra: Record<string, string> = {}) => ({
  Authorization: `Bearer ${at}`,
  ...extra,
});

describe("Dropbox stub: authorize flow", () => {
  it("serves a fake consent page under /oauth2/authorize", async () => {
    const url = new URL(
      "http://localhost:5173/api/stub/dropbox/oauth2/authorize?redirect_uri=...&state=abc",
    );
    const res = await stubDropboxPage(req(url.href), url);
    expect(res?.status).toBe(200);
    const text = await res!.text();
    expect(text).toMatch(/LOCAL STUB/);
    expect(text).toMatch(/Allow DearKarl/);
  });

  it("an allow decision redirects back with a tradeable code", async () => {
    const url = new URL(
      "http://localhost:5173/api/stub/dropbox/oauth2/decide?decision=allow&email=ania%40example.com&state=n1&redirect_uri=http%3A%2F%2Flocalhost%3A5173%2Fapi%2Fdropbox%2Fcallback",
    );
    const res = await stubDropboxPage(req(url.href), url);
    expect(res?.status).toBe(302);
    const loc = new URL(res!.headers.get("Location")!);
    expect(loc.searchParams.get("code")).toBe("dbxstub:ania@example.com");
    expect(loc.searchParams.get("state")).toBe("n1");
  });

  it("a deny decision sets error=access_denied", async () => {
    const url = new URL("http://localhost:5173/api/stub/dropbox/oauth2/decide?decision=deny&state=n1");
    const res = await stubDropboxPage(req(url.href), url);
    expect(res?.status).toBe(302);
    const loc = new URL(res!.headers.get("Location")!);
    expect(loc.searchParams.get("error")).toBe("access_denied");
  });
});

describe("Dropbox stub: token exchange", () => {
  it("trades a code for access + refresh tokens with the write scope", async () => {
    const { at, rt } = await makeAccount(fresh());
    expect(at).toMatch(/^stub-dbxat\./);
    expect(rt).toMatch(/^stub-dbxrt\./);
  });

  it("rejects a bad code", async () => {
    const res = await api("https://api.dropboxapi.com/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({ code: "nope", grant_type: "authorization_code" }),
    });
    expect(res.status).toBe(400);
  });

  it("refreshes a valid refresh token; a revoked grant is refused", async () => {
    const email = fresh();
    const { at, rt } = await makeAccount(email);
    const refresh = () =>
      api("https://api.dropboxapi.com/oauth2/token", {
        method: "POST",
        body: new URLSearchParams({ refresh_token: rt, grant_type: "refresh_token" }),
      });
    expect((await refresh()).status).toBe(200);

    // The token endpoint's revoke also revokes the grant: refresh now fails.
    await api("https://api.dropboxapi.com/oauth2/token/revoke", {
      method: "POST",
      headers: bearer(at),
    });
    expect((await refresh()).status).toBe(400);
  });
});

describe("Dropbox stub: file API", () => {
  it("creates the app folder once, then reports 409 as already-there", async () => {
    const email = fresh();
    const { at } = await makeAccount(email);
    const create = () =>
      api("https://api.dropboxapi.com/2/files/create_folder_v2", {
        method: "POST",
        headers: bearer(at),
        body: JSON.stringify({ path: "/dearkarl" }),
      });
    expect((await create()).status).toBe(200);
    expect((await create()).status).toBe(409);
  });

  it("lists an empty folder, then files after an upload", async () => {
    const email = fresh();
    const { at } = await makeAccount(email);
    const create = () =>
      api("https://api.dropboxapi.com/2/files/create_folder_v2", {
        method: "POST", headers: bearer(at), body: JSON.stringify({ path: "/dearkarl" }),
      });
    await create();
    const list = () =>
      api("https://api.dropboxapi.com/2/files/list_folder", {
        method: "POST", headers: bearer(at), body: JSON.stringify({ path: "/dearkarl", recursive: false }),
      });
    expect(((await (await list()).json()) as { entries: unknown[] }).entries).toHaveLength(0);

    await api("https://content.dropboxapi.com/2/files/upload", {
      method: "POST",
      headers: bearer(at, { "Dropbox-API-Arg": JSON.stringify({ path: "/dearkarl/2026-12-02-10-04-05-hi.md" }) }),
      body: "body",
    });
    const entries = ((await (await list()).json()) as { entries: Array<{ name: string }> }).entries;
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe("2026-12-02-10-04-05-hi.md");
  });

  it("downloads the file that was uploaded", async () => {
    const email = fresh();
    const { at } = await makeAccount(email);
    await api("https://api.dropboxapi.com/2/files/create_folder_v2", {
      method: "POST", headers: bearer(at), body: JSON.stringify({ path: "/dearkarl" }),
    });
    await api("https://content.dropboxapi.com/2/files/upload", {
      method: "POST",
      headers: bearer(at, { "Dropbox-API-Arg": JSON.stringify({ path: "/dearkarl/x.md" }) }),
      body: "hello",
    });
    const dl = await api("https://content.dropboxapi.com/2/files/download", {
      method: "POST",
      headers: bearer(at, { "Dropbox-API-Arg": JSON.stringify({ path: "/dearkarl/x.md" }) }),
    });
    expect(await dl.text()).toBe("hello");
  });
});

describe("Dropbox stub: e2e controls", () => {
  it("state reflects the account; expire/restore flips it", async () => {
    const email = fresh();
    await makeAccount(email);
    const { at } = await makeAccount(email); // already exists, same email
    await api("https://content.dropboxapi.com/2/files/upload", {
      method: "POST",
      headers: bearer(at, { "Dropbox-API-Arg": JSON.stringify({ path: "/dearkarl/x.md" }) }),
      body: "hello",
    });
    let s = dropboxStateFor(email);
    expect(s?.connected).toBe(true);
    expect(s?.files).toHaveLength(1);

    const flip = async (action: string) => {
      const url = new URL(`http://localhost:5173/api/stub/dropbox/${action}`);
      const res = await stubDropboxPage(
        req(url.href, { method: "POST", body: new URLSearchParams({ email }) }),
        url,
      );
      expect(res?.status).toBe(200);
    };
    await flip("expire");
    expect(dropboxStateFor(email)?.connected).toBe(false);
    await flip("restore");
    expect(dropboxStateFor(email)?.connected).toBe(true);
  });

  it("renders a dashboard that names the account", () => {
    const html = dropboxDashboard();
    expect(html).toMatch(/@example\.com/);
  });
});
