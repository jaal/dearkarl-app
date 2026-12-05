import { isBuildNotesState, type BuildNotesState } from "../../shared/api";
import UsersDB, { BuildNotesDB } from "../db";
import ErrorResponse, { ApiErrors } from "./errors";
import { getPayload, getSid } from "./utils";

/**
 * `GET /api/build-notes`: is the signed-in user on the build-notes list?
 * `POST /api/build-notes {subscribed}`: the account page's switch, which is
 * where consent is given or withdrawn after sign-up.
 */
export async function buildNotesHandler(
  request: Request,
  db: Env["DB"],
  now: () => number = Date.now,
): Promise<Response> {
  const sid = getSid(request);
  if (!sid) return new ErrorResponse(ApiErrors.NoSid);
  const user = await new UsersDB(db).getUserBySid(sid);
  if (!user) return new ErrorResponse(ApiErrors.NoUser);

  const list = new BuildNotesDB(db);
  if (request.method === "POST") {
    const payload = await getPayload(request);
    if (!isBuildNotesState(payload)) return new ErrorResponse(ApiErrors.InvalidRequest);
    if (payload.subscribed) await list.subscribe(user.email, "account", now());
    else await list.unsubscribe(user.email);
  } else if (request.method !== "GET") {
    return new ErrorResponse(ApiErrors.InvalidRequest);
  }

  const body: BuildNotesState = { subscribed: await list.isSubscribed(user.email) };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
