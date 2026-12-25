import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, test as it, vi } from "vitest";
import { GET, POST } from "@/app/api/notes/route";
import { type Database, getDb } from "@/server/db/client";
import { notes } from "@/server/db/schema";
import { LATEST_API_VERSION } from "@/server/http/versions";
import * as repo from "@/server/repositories/api-credentials";
import {
  authenticateApiCredential,
  createApiCredential,
  listApiCredentials,
  revokeApiCredential,
  runIdempotent,
} from "@/server/services/api-credentials";
import { registerActor, resetDatabase } from "../helpers";

beforeEach(resetDatabase);

async function credential() {
  const owner = await registerActor("owner@example.com");
  const created = await createApiCredential(owner, "CI");
  if (!created.ok) {
    throw new Error(created.error);
  }
  return { owner, secret: created.secret };
}

function request(method: string, secret: string | null, body?: unknown, key?: string) {
  const headers = new Headers({
    "content-type": "application/json",
    "api-version": LATEST_API_VERSION,
  });
  if (secret) {
    headers.set("authorization", `Bearer ${secret}`);
  }
  if (key) {
    headers.set("idempotency-key", key);
  }
  return new Request("http://localhost/api/notes", {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function listRequest(secret: string, query: string) {
  return new Request(`http://localhost/api/notes${query}`, {
    headers: { "api-version": LATEST_API_VERSION, authorization: `Bearer ${secret}` },
  });
}

async function noteScope(key: string) {
  const { owner } = await credential();
  return { organizationId: owner.organizationId, route: "POST /api/notes", key };
}

function addNote(db: Database, organizationId: string) {
  return db.insert(notes).values({ organizationId, title: "Title", body: "Text" });
}

function countNotes() {
  return getDb().$count(notes);
}

describe("API credentials", () => {
  it("ACC-020 the database holds no secret of a credential", async () => {
    const { owner, secret } = await credential();
    const rows = await getDb().execute(sql`SELECT * FROM api_credentials`);
    expect(JSON.stringify(rows.rows).includes(secret)).toBe(false);
    expect((await listApiCredentials(owner))[0]?.displayPrefix).toBe(secret.slice(0, 10));
  });

  it("API-001 a credential acts as a member of its organization", async () => {
    const { owner, secret } = await credential();
    const actor = await authenticateApiCredential(secret);
    expect(actor).toMatchObject({ organizationId: owner.organizationId, role: "member" });
  });

  it("API-002 a revoked credential and a missing credential get 401", async () => {
    const { owner, secret } = await credential();
    const [row] = await listApiCredentials(owner);
    expect(await revokeApiCredential(owner, String(row?.id))).toBe(true);
    expect((await GET(request("GET", secret))).status).toBe(401);
    const missing = await GET(request("GET", null));
    expect(missing.status).toBe(401);
    expect(missing.headers.get("content-type")).toBe("application/problem+json");
    expect(await missing.json()).toMatchObject({
      type: "about:blank",
      title: "Unauthorized",
      status: 401,
    });
  });
});

describe("the notes API", () => {
  it("API-003 a POST creates a note, and a GET lists it", async () => {
    const { secret } = await credential();
    const created = await POST(request("POST", secret, { title: "First", body: "Text" }));
    expect(created.status).toBe(201);
    const listed = await (await GET(request("GET", secret))).json();
    expect(listed.items.map((note: { title: string }) => note.title)).toEqual(["First"]);
  });

  it("API-018 a list answers one page, newest first, and the cursor of the next", async () => {
    const { owner, secret } = await credential();
    // Three notes in one millisecond. A Date keeps only milliseconds, so this is where a cursor can lose a note.
    for (const micros of ["100", "200", "300"]) {
      const createdAt = sql`${`2026-01-01T00:00:00.123${micros}Z`}::timestamptz`;
      await getDb()
        .insert(notes)
        .values({ organizationId: owner.organizationId, title: micros, body: "Text", createdAt });
    }
    const first = await (await GET(listRequest(secret, "?limit=2"))).json();
    expect(first.items).toHaveLength(2);
    expect(first.next_cursor).toEqual(expect.any(String));
    const cursor = `?limit=2&cursor=${encodeURIComponent(first.next_cursor)}`;
    const second = await (await GET(listRequest(secret, cursor))).json();
    expect(second.items).toHaveLength(1);
    expect(second.next_cursor).toBeUndefined();
    const ids = [...first.items, ...second.items].map((note: { id: string }) => note.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("API-019 a limit above 100 or a cursor that the API did not give gets 400", async () => {
    const { secret } = await credential();
    for (const query of ["?limit=101", "?cursor=not-a-cursor"]) {
      const res = await GET(listRequest(secret, query));
      expect(res.status).toBe(400);
      expect(res.headers.get("content-type")).toBe("application/problem+json");
    }
  });

  it("API-004 a retry with the same Idempotency-Key and body returns the first response", async () => {
    const { secret } = await credential();
    const first = await POST(request("POST", secret, { title: "Once", body: "Text" }, "key-1"));
    const again = await POST(request("POST", secret, { title: "Once", body: "Text" }, "key-1"));
    expect(again.status).toBe(201);
    expect(await again.json()).toEqual(await first.json());
    expect(await countNotes()).toBe(1);
  });

  it("API-005 an Idempotency-Key with another body gets 422", async () => {
    const { secret } = await credential();
    await POST(request("POST", secret, { title: "One", body: "Text" }, "key-2"));
    const other = await POST(request("POST", secret, { title: "Two", body: "Text" }, "key-2"));
    expect(other.status).toBe(422);
    expect(await other.json()).toMatchObject({
      type: "urn:problem-type:idempotency_key_reused",
      status: 422,
    });
  });

  it("API-006 a retry while the first request runs gets 409", async () => {
    const scope = await noteScope("key-3");
    let finish: () => void = () => undefined;
    const started = Promise.withResolvers<void>();
    const running = runIdempotent(scope, "{}", async () => {
      started.resolve();
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return { status: 201, body: {} };
    });
    await started.promise;
    const retry = await runIdempotent(scope, "{}", async () => ({ status: 201, body: {} }));
    finish();
    await running;
    expect(retry.status).toBe(409);
  });

  it("API-007 a server error keeps no work and no response, so a retry runs again", async () => {
    const scope = await noteScope("key-4");
    const failed = await runIdempotent(scope, "{}", async (db) => {
      await addNote(db, scope.organizationId);
      return { status: 503, body: {} };
    });
    expect(failed.status).toBe(503);
    expect(await countNotes()).toBe(0);
    const retry = await runIdempotent(scope, "{}", async () => ({
      status: 201,
      body: { ok: true },
    }));
    expect(retry).toEqual({ status: 201, body: { ok: true } });
  });

  it("API-008 work whose response is not saved rolls back, so a retry does it once", async () => {
    const scope = await noteScope("key-5");
    const operation = async (db: Database) => {
      await addNote(db, scope.organizationId);
      return { status: 201, body: {} };
    };
    const store = vi
      .spyOn(repo, "storeIdempotentResponse")
      .mockRejectedValueOnce(new Error("connection lost"));
    await expect(runIdempotent(scope, "{}", operation)).rejects.toThrow("connection lost");
    store.mockRestore();
    expect(await countNotes()).toBe(0);
    expect((await runIdempotent(scope, "{}", operation)).status).toBe(201);
    expect(await countNotes()).toBe(1);
  });

  it("API-004 parallel requests with one Idempotency-Key do the work once", async () => {
    const { secret } = await credential();
    const send = () => POST(request("POST", secret, { title: "Once", body: "Text" }, "key-6"));
    const statuses = (await Promise.all(Array.from({ length: 8 }, send))).map((r) => r.status);
    expect(statuses.filter((status) => status !== 201 && status !== 409)).toEqual([]);
    expect(statuses).toContain(201);
    expect(await countNotes()).toBe(1);
  });

  it("API-009 one Idempotency-Key on two routes is two writes", async () => {
    const scope = await noteScope("key-7");
    const operation = async (db: Database) => {
      await addNote(db, scope.organizationId);
      return { status: 201, body: {} };
    };
    await runIdempotent(scope, "{}", operation);
    await runIdempotent({ ...scope, route: "POST /api/other" }, "{}", operation);
    expect(await countNotes()).toBe(2);
  });
});
