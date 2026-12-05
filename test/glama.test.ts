import { describe, expect, it } from "vitest";
import { glamaClaim } from "../worker/glama";

describe("Glama connector claim", () => {
  it("answers GET on /mcp/.well-known/glama.json without auth", async () => {
    const res = glamaClaim(new Request("https://dearkarl.com/mcp/.well-known/glama.json"));
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as { $schema: string; claim: string };
    expect(body.$schema).toBe("https://glama.ai/mcp/schemas/connector.json");
    expect(body.claim).toMatch(/^glama_claim_/);
  });

  it("leaves every other request to the normal handlers", () => {
    expect(glamaClaim(new Request("https://dearkarl.com/mcp"))).toBeNull();
    expect(glamaClaim(new Request("https://dearkarl.com/.well-known/glama.json"))).toBeNull();
    expect(
      glamaClaim(new Request("https://dearkarl.com/mcp/.well-known/glama.json", { method: "POST" })),
    ).toBeNull();
  });
});
