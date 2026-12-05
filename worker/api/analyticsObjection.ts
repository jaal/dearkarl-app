import { isAnalyticsObjectionState, type AnalyticsObjectionState } from "../../shared/api";
import { Analytics, noAnalytics } from "../analytics";
import UsersDB from "../db";
import ErrorResponse, { ApiErrors } from "./errors";
import { getPayload, getSid } from "./utils";

/**
 * `GET /api/analytics-objection`: has the signed-in user objected to the
 * service events? `POST /api/analytics-objection {objected}`: the account
 * page's switch (GDPR art. 21, privacy notice §11).
 *
 * Objecting stops every event about the account (worker/analytics.ts reads
 * the flag before each one) and asks PostHog to delete the events already
 * sent, as the notice promises. Unticking lets them flow again. Neither the
 * objection nor its withdrawal is itself reported to PostHog.
 */
export async function analyticsObjectionHandler(
  request: Request,
  db: Env["DB"],
  analytics: Analytics = noAnalytics,
  now: () => number = Date.now,
): Promise<Response> {
  const sid = getSid(request);
  if (!sid) return new ErrorResponse(ApiErrors.NoSid);
  const users = new UsersDB(db);
  const user = await users.getUserBySid(sid);
  if (!user) return new ErrorResponse(ApiErrors.NoUser);

  let objected = user.analytics_objected_at != null;
  if (request.method === "POST") {
    const payload = await getPayload(request);
    if (!isAnalyticsObjectionState(payload)) return new ErrorResponse(ApiErrors.InvalidRequest);
    await users.setAnalyticsObjected(user.email, payload.objected, now());
    if (payload.objected && !objected) analytics.deleteAccount(user.email);
    objected = payload.objected;
  } else if (request.method !== "GET") {
    return new ErrorResponse(ApiErrors.InvalidRequest);
  }

  const body: AnalyticsObjectionState = { objected };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
