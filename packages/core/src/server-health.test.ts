import { describe, expect, it } from "vitest";
import { answersLikePass1 } from "./server-health";

const answering = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe("Checking that an address is a pass1 server", () => {
  it("accepts a server whose health check answers ok", async () => {
    expect(await answersLikePass1("https://pass1.example.com", answering(200, { status: "ok" }))).toBe(true);
  });

  it("refuses an address that answers something else, or not at all", async () => {
    expect(await answersLikePass1("https://example.com", answering(200, { hello: "world" }))).toBe(false);
    expect(await answersLikePass1("https://example.com", answering(503, { status: "unavailable" }))).toBe(false);
    expect(await answersLikePass1("https://nowhere.invalid", (async () => { throw new TypeError("offline"); }) as typeof fetch)).toBe(false);
  });
});
