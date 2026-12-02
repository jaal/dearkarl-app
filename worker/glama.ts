/**
 * Glama's ownership check for the dearkarl.com/mcp connector listing
 * (https://glama.ai/mcp/connectors/com.dearkarl/dearkarl). The claim token is
 * public by design: Glama binds it to our Glama account and it must stay
 * published to keep the listing verified. Answered before the OAuth provider,
 * which would otherwise demand a token for anything under /mcp.
 */
export const GLAMA_CLAIM_PATH = "/mcp/.well-known/glama.json";

const CLAIM = {
  $schema: "https://glama.ai/mcp/schemas/connector.json",
  claim: "glama_claim_5QPmFXi2aZoswoJfOyPkefn4gBWUnClR",
};

export function glamaClaim(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (new URL(request.url).pathname !== GLAMA_CLAIM_PATH) return null;
  return Response.json(CLAIM, { headers: { "Cache-Control": "public, max-age=300" } });
}
