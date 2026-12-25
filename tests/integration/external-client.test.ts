import { existsSync } from "node:fs";
import { beforeEach, describe, expect, test as it } from "vitest";
import { GET, POST } from "@/app/api/notes/route";
import { GET as docsPage } from "@/app/docs/api/route";
import { VIEWER_FILE } from "@/server/http/api-docs";
import { LATEST_API_VERSION } from "@/server/http/versions";
import { createApiCredential } from "@/server/services/api-credentials";
import { registerActor, resetDatabase } from "../helpers";

// These tests send what an outside client sends: a URL, headers, and a body.
const NOTES = "http://localhost/api/notes";
const OTHER_ORIGIN = /(?:src|href|from)\s*=?\s*"(?:https?:)?\/\//u;

let secret = "";
beforeEach(async () => {
  await resetDatabase();
  const created = await createApiCredential(await registerActor("client@example.com"), "client");
  if (!created.ok) {
    throw new Error(created.error);
  }
  ({ secret } = created);
});

function call(headers: Record<string, string>, body?: unknown) {
  return new Request(NOTES, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${secret}`, ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("Api-Version", () => {
  it.each([
    ["no header", {}],
    ["an unknown date", { "api-version": "2020-01-01" }],
    ["a value that is not a date", { "api-version": "latest" }],
  ])("API-015 a request with %s gets 400 problem details", async (_name, headers) => {
    const response = await GET(call(headers));
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(response.headers.get("vary")).toBe("Api-Version");
    expect(response.headers.get("api-version")).toBeNull();
    expect(await response.json()).toMatchObject({
      type: "urn:problem-type:invalid_api_version",
      status: 400,
    });
  });

  it("API-015 a write with no header does no work", async () => {
    const response = await POST(call({}, { title: "Title", body: "Text" }));
    expect(response.status).toBe(400);
    const listed = await (await GET(call({ "api-version": LATEST_API_VERSION }))).json();
    expect(listed.items).toEqual([]);
  });

  it("API-016 a response echoes the resolved date and varies on the header", async () => {
    const headers = { "api-version": LATEST_API_VERSION };
    for (const response of [
      await POST(call(headers, { title: "T", body: "B" })),
      await GET(call(headers)),
    ]) {
      expect(response.status).toBeLessThan(300);
      expect(response.headers.get("api-version")).toBe(LATEST_API_VERSION);
      expect(response.headers.get("vary")).toBe("Api-Version");
    }
  });

  it("API-016 an error after the date resolves echoes the date too", async () => {
    secret = "sk_unknown";
    const response = await GET(call({ "api-version": LATEST_API_VERSION }));
    expect(response.status).toBe(401);
    expect(response.headers.get("api-version")).toBe(LATEST_API_VERSION);
    expect(response.headers.get("vary")).toBe("Api-Version");
  });
});

describe("the API reference page", () => {
  it("API-017 anyone gets the page, and it loads RapiDoc and the document from this origin", async () => {
    const response = docsPage();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const html = await response.text();
    expect(html).toContain(`src="${VIEWER_FILE}"`);
    expect(html).toContain(`spec-url="/api/openapi.json"`);
    expect(html).not.toMatch(OTHER_ORIGIN);
    expect(existsSync(`node_modules/rapidoc/dist${VIEWER_FILE}`)).toBe(true);
  });
});
