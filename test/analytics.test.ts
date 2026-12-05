import { describe, expect, it } from "vitest";
import { Analytics, hashEmail, sizeBucket, elasticErrorClass } from "../worker/analytics";

type Sent = { url: string; body: any; headers: Record<string, string> };

function harness(env: object) {
  const sent: Sent[] = [];
  const pending: Promise<unknown>[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({
      url,
      body: JSON.parse(String(init.body)),
      headers: init.headers as Record<string, string>,
    });
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  const a = new Analytics(env, (p) => pending.push(p), fetcher);
  return { a, sent, settle: () => Promise.all(pending) };
}

const KEY = "test-key-0123456789";

describe("worker analytics (decisions/0014)", () => {
  it("sends nothing without ANALYTICS_HASH_KEY", async () => {
    const { a, sent, settle } = harness({});
    a.account("me@example.com", "account_created", {});
    a.anonymous("account_deleted", {});
    a.deleteAccount("me@example.com");
    await settle();
    expect(sent).toHaveLength(0);
  });

  it("keys account events by an HMAC of the normalised email, never the email", async () => {
    const { a, sent, settle } = harness({ ANALYTICS_HASH_KEY: KEY });
    a.account("  Me@Example.com ", "mail_received", { outcome: "saved", size_bucket: "<10k" });
    await settle();
    const id = await hashEmail(KEY, "me@example.com");
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(sent[0].body.distinct_id).toBe(id);
    expect(JSON.stringify(sent[0].body)).not.toMatch(/example\.com/i);
    expect(sent[0].body.properties).toMatchObject({
      outcome: "saved",
      size_bucket: "<10k",
      $process_person_profile: false,
      is_internal: false,
    });
    expect(sent[0].url).toBe("https://eu.i.posthog.com/i/v0/e/");
  });

  it("a different key gives a different id", async () => {
    expect(await hashEmail(KEY, "a@b.c")).not.toBe(await hashEmail("other", "a@b.c"));
  });

  it("anonymous events carry the fixed id 'worker'", async () => {
    const { a, sent, settle } = harness({ ANALYTICS_HASH_KEY: KEY });
    a.anonymous("mail_received", { outcome: "sender_rejected", size_bucket: "<100k" });
    await settle();
    expect(sent[0].body.distinct_id).toBe("worker");
  });

  it("tags Olek's own accounts as internal by hash", async () => {
    const id = await hashEmail(KEY, "me@example.com");
    const { a, sent, settle } = harness({
      ANALYTICS_HASH_KEY: KEY,
      ANALYTICS_INTERNAL_HASHES: `deadbeef, ${id}`,
    });
    a.account("me@example.com", "account_created", {});
    await settle();
    expect(sent[0].body.properties.is_internal).toBe(true);
  });

  it("deleting an account asks PostHog to delete the person and its events", async () => {
    const { a, sent, settle } = harness({
      ANALYTICS_HASH_KEY: KEY,
      POSTHOG_PERSONAL_API_KEY: "phx_test",
    });
    a.deleteAccount("me@example.com");
    await settle();
    expect(sent[0].url).toBe("https://eu.posthog.com/api/projects/319553/persons/bulk_delete/");
    expect(sent[0].body).toEqual({
      distinct_ids: [await hashEmail(KEY, "me@example.com")],
      delete_events: true,
    });
    expect(sent[0].headers.Authorization).toBe("Bearer phx_test");
  });

  it("a failing PostHog never throws into the caller", async () => {
    const pending: Promise<unknown>[] = [];
    const a = new Analytics({ ANALYTICS_HASH_KEY: KEY }, (p) => pending.push(p), (async () => {
      throw new Error("down");
    }) as unknown as typeof fetch);
    a.account("me@example.com", "account_created", {});
    a.anonymous("account_deleted", {});
    await expect(Promise.all(pending)).resolves.toBeDefined();
  });

  describe("an account that objected (GDPR art. 21)", () => {
    function objecting(check: (email: string) => Promise<boolean>) {
      const sent: any[] = [];
      const pending: Promise<unknown>[] = [];
      const fetcher = (async (_url: string, init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)));
        return new Response("{}", { status: 200 });
      }) as unknown as typeof fetch;
      const a = new Analytics({ ANALYTICS_HASH_KEY: KEY }, (p) => pending.push(p), fetcher, check);
      return { a, sent, settle: () => Promise.all(pending) };
    }

    it("gets no account events; others' and anonymous events still go", async () => {
      const { a, sent, settle } = objecting(async (e) => e === "no@example.com");
      a.account("no@example.com", "mail_received", { outcome: "saved", size_bucket: "<10k" });
      a.account("no@example.com", "mcp_call", { tool: "list_files", outcome: "ok" });
      a.account("yes@example.com", "address_changed", {});
      a.anonymous("server_error", { error_class: "unknown", route: "app" });
      await settle();
      expect(sent.map((b) => b.event).sort()).toEqual(["address_changed", "server_error"]);
      expect(sent.find((b) => b.event === "address_changed").distinct_id).toBe(
        await hashEmail(KEY, "yes@example.com"),
      );
      expect(sent.find((b) => b.event === "server_error").distinct_id).toBe("worker");
    });

    it("drops the event when the objection cannot be read", async () => {
      const { a, sent, settle } = objecting(async () => {
        throw new Error("D1 down");
      });
      a.account("me@example.com", "account_created", {});
      await expect(settle()).resolves.toBeDefined();
      expect(sent).toHaveLength(0);
    });

    it("looks the objection up once per address per request", async () => {
      let lookups = 0;
      const { a, sent, settle } = objecting(async () => {
        lookups++;
        return false;
      });
      a.account("me@example.com", "mcp_call", { tool: "list_files", outcome: "ok" });
      a.account(" Me@Example.com", "mcp_call", { tool: "read_file", outcome: "ok" });
      await settle();
      expect(lookups).toBe(1);
      expect(sent).toHaveLength(2);
    });
  });

  it("buckets sizes and classes Elastic errors without their message", () => {
    expect([9_999, 10_000, 999_999, 1_000_000].map(sizeBucket)).toEqual(["<10k", "<100k", "<1M", "≥1M"]);
    expect(elasticErrorClass(new Error("Elastic 401: bad key"))).toBe("elastic_4xx");
    expect(elasticErrorClass(new Error("HTTP 503"))).toBe("elastic_5xx");
    expect(elasticErrorClass(new Error("socket hang up"))).toBe("elastic_other");
  });
});
