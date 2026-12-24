import { readdirSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeEach, expect, test as it, vi } from "vitest";
import { z } from "zod";
import { POST } from "@/app/api/notes/route";
import { GET as getDocument } from "@/app/api/openapi.json/route";
import { getDb } from "@/server/db/client";
import { notes } from "@/server/db/schema";
import { type WriteContract, writeRoute } from "@/server/http/contract";
import { contracts } from "@/server/http/contracts";
import { LATEST_API_VERSION } from "@/server/http/versions";
import { createApiCredential } from "@/server/services/api-credentials";
import { registerActor, resetDatabase } from "../helpers";

const ROUTE_FILE = /\/route\.ts$/u;
const PARAM = /\[(?<name>\w+)\]/gu;

let secret = "";
beforeEach(async () => {
  await resetDatabase();
  const created = await createApiCredential(await registerActor("owner@example.com"), "CI");
  if (!created.ok) {
    throw new Error(created.error);
  }
  ({ secret } = created);
});

function post(body: string, key?: string) {
  const headers = new Headers({
    authorization: `Bearer ${secret}`,
    "api-version": LATEST_API_VERSION,
  });
  if (key) {
    headers.set("idempotency-key", key);
  }
  return new Request("http://localhost/api/notes", { method: "POST", headers, body });
}

const contract = {
  method: "post",
  path: "/api/notes",
  summary: "A test endpoint",
  body: z.strictObject({}),
  responses: { 201: z.object({ id: z.string(), items: z.array(z.object({ id: z.string() })) }) },
} as const satisfies WriteContract;

it.each([
  ["a wrong type", '{"title":5,"body":"Text"}'],
  ["a missing field", '{"title":"Title"}'],
  ["an unknown field", '{"title":"Title","body":"Text","role":"owner"}'],
  ["null", "null"],
])("API-010 a body with %s gets 422 and creates no note", async (_name, body) => {
  const response = await POST(post(body));
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({
    type: "urn:problem-type:invalid_request",
    status: 422,
  });
  expect(await getDb().$count(notes)).toBe(0);
});

it("API-010 a body that is not JSON gets 400", async () => {
  const response = await POST(post("{"));
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    type: "urn:problem-type:invalid_json",
    status: 400,
  });
});

it("API-011 the response and its stored copy hold only the fields of the contract", async () => {
  const row = { id: "1", secret: "TOP-SECRET", items: [{ id: "2", secret: "TOP-SECRET" }] };
  const route = writeRoute(contract, async ({ reply }) => reply(201, row));
  const expected = { id: "1", items: [{ id: "2" }] };
  expect(await (await route(post("{}", "key"))).json()).toEqual(expected);
  const { rows } = await getDb().execute(sql`SELECT response FROM idempotency_keys`);
  expect(rows).toEqual([{ response: expected }]);
  expect(await (await route(post("{}", "key"))).json()).toEqual(expected);
});

it("API-012 a response outside the contract gets 500 and keeps no work", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const route = writeRoute(contract, async ({ actor, db, reply }) => {
    await db
      .insert(notes)
      .values({ organizationId: actor.organizationId, title: "Title", body: "Text" });
    return reply(201, JSON.parse('{"id":1}'));
  });
  expect((await route(post("{}", "key"))).status).toBe(500);
  expect(await getDb().$count(notes)).toBe(0);
  const { rows } = await getDb().execute(sql`SELECT key FROM idempotency_keys`);
  expect(rows).toEqual([]);
});

it("API-013 the OpenAPI document needs no credential and holds every endpoint", async () => {
  const response = getDocument();
  expect(response.status).toBe(200);
  const document = await response.json();

  const declared = contracts
    .map(({ method, path }) => `${method} ${path}`)
    .sort((a, b) => a.localeCompare(b));
  const documented = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.keys(typeof methods === "object" && methods !== null ? methods : {}).map(
      (method) => `${method} ${path}`,
    ),
  );
  expect(documented.sort()).toEqual(declared);

  // Each route file under /api, except the document and the health check, exports exactly the methods of its contracts.
  const files = readdirSync("src/app/api", { recursive: true, encoding: "utf8" }).filter(
    (file) =>
      file.endsWith("route.ts") && !file.startsWith("openapi.json") && !file.startsWith("health"),
  );
  const exported: string[] = [];
  for (const file of files) {
    const folder = file.replace(ROUTE_FILE, "");
    const route: object = await import(`../../src/app/api/${folder}/route.ts`);
    const path = folder.replace(PARAM, "{$<name>}");
    for (const method of Object.keys(route)) {
      exported.push(`${method.toLowerCase()} /api/${path}`);
    }
  }
  expect(exported.sort((a, b) => a.localeCompare(b))).toEqual(declared);
});

const documentShape = z.object({
  paths: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({ parameters: z.array(z.object({ name: z.string(), in: z.string() }).loose()) }),
    ),
  ),
});

it("API-014 every operation of the document declares the required Api-Version header", async () => {
  const { paths } = documentShape.parse(await getDocument().json());
  const operations = Object.values(paths).flatMap((methods) => Object.values(methods));
  expect(operations.length).toBe(contracts.length);
  for (const { parameters } of operations) {
    expect(parameters).toContainEqual(
      expect.objectContaining({ name: "Api-Version", in: "header", required: true }),
    );
  }
});
