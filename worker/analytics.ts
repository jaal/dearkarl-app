/**
 * Outcome events from the hosted worker to PostHog (decisions/0014 in
 * dearkarl-lab, NON-NEGOTIABLES amendment 3).
 *
 * The list below is closed: a new event or property is a change to 0014
 * first. No event carries anything a user sent, an address, a file name, a
 * URL or an exception message. `error_class` comes from ERROR_CLASSES only.
 *
 * An event about an account is keyed by HMAC-SHA256(ANALYTICS_HASH_KEY,
 * normalised email). Without that secret (local runs, tests, self-hosting)
 * nothing is sent at all. Capture never blocks the request and never throws:
 * a failed send is dropped.
 *
 * An account can object (GDPR art. 21) with the switch on the account page.
 * Then no event about that account is sent: `account()` asks `isObjected`
 * first, and drops the event if the answer is yes or the lookup fails.
 * Anonymous events name nobody and are not affected.
 */
import UsersDB from "./db";

const CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";
/** The public project key the site already uses (src/analytics.ts). */
const PROJECT_KEY = "phc_CMCqANN993C6xKYbSVk6nCCS8e6pRU8fG33VFUE8xrZA";
/** PostHog project `dearkarl.com`. */
const PROJECT_ID = 319553;
const PERSONS_API = `https://eu.posthog.com/api/projects/${PROJECT_ID}/persons/bulk_delete/`;

export const ERROR_CLASSES = [
  "drive_auth",
  "drive_error",
  "google_auth",
  "elastic_4xx",
  "elastic_5xx",
  "elastic_other",
  "timeout",
  "unknown",
] as const;
export type ErrorClass = (typeof ERROR_CLASSES)[number];

export type SizeBucket = "<10k" | "<100k" | "<1M" | "≥1M";
export type StatusClass = "2xx" | "4xx" | "5xx";
/** Fixed route names for server_error: never a URL. */
export type RouteName = "app" | "mcp" | "email";

/** Events about an account: keyed by the hash of its email. */
type AccountEvents = {
  account_created: Record<string, never>;
  drive_connected: { reconnect: boolean };
  address_changed: Record<string, never>;
  claude_connected: { via: "pat" | "oauth" };
  mail_received: { outcome: "saved" | "failed"; size_bucket: SizeBucket; error_class?: ErrorClass };
  mcp_call: { tool: "list_files" | "read_file"; outcome: "ok" | "error"; error_class?: ErrorClass };
  login_code_sent: { outcome: "ok" | "error"; status_class?: StatusClass };
  server_error: { error_class: ErrorClass; route: RouteName };
};

/** Events with no identifier: people who are not our users, or no account known. */
type AnonymousEvents = {
  mail_received: { outcome: "sender_rejected"; size_bucket: SizeBucket };
  account_deleted: Record<string, never>;
  server_error: { error_class: ErrorClass; route: RouteName };
};

type AnalyticsEnv = {
  ANALYTICS_HASH_KEY?: string;
  /** Comma-separated hashes of Olek's own accounts: tagged is_internal. */
  ANALYTICS_INTERNAL_HASHES?: string;
  /** Personal API key with person:write, for deleting an account's events. */
  POSTHOG_PERSONAL_API_KEY?: string;
};

export function sizeBucket(bytes: number): SizeBucket {
  if (bytes < 10_000) return "<10k";
  if (bytes < 100_000) return "<100k";
  if (bytes < 1_000_000) return "<1M";
  return "≥1M";
}

export function statusClass(status: number): StatusClass | undefined {
  if (status >= 200 && status < 300) return "2xx";
  if (status >= 400 && status < 500) return "4xx";
  if (status >= 500 && status < 600) return "5xx";
  return undefined;
}

/** Elastic errors carry the HTTP status in their message (send-email.ts). */
export function elasticErrorClass(e: unknown): ErrorClass {
  const status = Number(String((e as Error)?.message ?? "").match(/\b([45]\d\d)\b/)?.[1]);
  if (status >= 400 && status < 500) return "elastic_4xx";
  if (status >= 500) return "elastic_5xx";
  return "elastic_other";
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function hashEmail(key: string, email: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(normaliseEmail(email)));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Has this account objected to the service events? */
export type ObjectionCheck = (email: string) => Promise<boolean>;

export class Analytics {
  private readonly env: AnalyticsEnv;
  /** One lookup per address per request, however many events it sends. */
  private readonly objected = new Map<string, Promise<boolean>>();

  constructor(
    /** The worker's env: the three optional fields above are read from it. */
    env: object,
    private readonly waitUntil: (p: Promise<unknown>) => void,
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
    /** Without one (tests, code with no database) nobody has objected. */
    private readonly isObjected: ObjectionCheck = async () => false,
  ) {
    this.env = env as AnalyticsEnv;
  }

  private get enabled(): boolean {
    return !!this.env.ANALYTICS_HASH_KEY;
  }

  /** An event about one account. */
  account<E extends keyof AccountEvents>(email: string, event: E, props: AccountEvents[E]): void {
    if (!this.enabled) return;
    this.waitUntil(
      this.hasObjected(email)
        .then(async (objected) => {
          if (objected) return;
          await this.send(await hashEmail(this.env.ANALYTICS_HASH_KEY!, email), event, props);
        })
        // A failed lookup rejects too: the event is dropped, never sent anyway.
        .catch(() => {}),
    );
  }

  private hasObjected(email: string): Promise<boolean> {
    const key = normaliseEmail(email);
    let answer = this.objected.get(key);
    if (!answer) {
      answer = this.isObjected(email);
      this.objected.set(key, answer);
    }
    return answer;
  }

  /** An event that names nobody. */
  anonymous<E extends keyof AnonymousEvents>(event: E, props: AnonymousEvents[E]): void {
    if (!this.enabled) return;
    this.waitUntil(this.send("worker", event, props).catch(() => {}));
  }

  /**
   * Ask PostHog to delete this account's person and every event keyed to it.
   * PostHog runs the deletion asynchronously; its published maximum is what
   * the privacy notice promises (30 days).
   */
  deleteAccount(email: string): void {
    const apiKey = this.env.POSTHOG_PERSONAL_API_KEY;
    if (!this.enabled || !apiKey) return;
    this.waitUntil(
      hashEmail(this.env.ANALYTICS_HASH_KEY!, email)
        .then((id) =>
          this.fetcher(PERSONS_API, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify({ distinct_ids: [id], delete_events: true }),
          }),
        )
        .then((res) => {
          // Status only: the body could echo the id back.
          if (!res.ok) console.error("posthog person delete failed:", res.status);
        })
        .catch(() => console.error("posthog person delete failed: network")),
    );
  }

  private async send(distinctId: string, event: string, props: object): Promise<void> {
    const internal = (this.env.ANALYTICS_INTERNAL_HASHES ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .includes(distinctId);
    await this.fetcher(CAPTURE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: PROJECT_KEY,
        event,
        distinct_id: distinctId,
        properties: {
          ...props,
          source: "worker",
          is_internal: internal,
          // No person profile, no $set, no IP: the id is all PostHog gets.
          $process_person_profile: false,
          $ip: null,
          $geoip_disable: true,
          $lib: "dearkarl-worker",
        },
      }),
    });
  }
}

/** The worker's analytics: an objection is read from the account in D1. */
export function workerAnalytics(env: Env, waitUntil: (p: Promise<unknown>) => void): Analytics {
  const users = new UsersDB(env.DB);
  return new Analytics(env, waitUntil, undefined, (email) => users.isAnalyticsObjected(email));
}

/** For code paths and tests with no request context: sends nothing. */
export const noAnalytics = new Analytics({}, () => {});
