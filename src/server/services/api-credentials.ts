import "server-only";

import { createHash } from "node:crypto";
import { type Database, getDb, withTransaction } from "../db/client";
import {
  API_CREDENTIAL_NAME_MAX,
  hashApiCredential,
  newApiCredential,
} from "../domain/api-credentials";
import { type Actor, allowed, ForbiddenError } from "../domain/authorization";
import * as repo from "../repositories/api-credentials";

function check(actor: Actor) {
  if (!allowed(actor, "organization:manage", { organizationId: actor.organizationId })) {
    throw new ForbiddenError("organization:manage");
  }
}

export type CreatedCredential =
  | { ok: true; secret: string; displayPrefix: string }
  | { ok: false; error: string };

/** Creates a credential and returns its secret. The secret is shown once and never stored, per ADR-0304. */
export async function createApiCredential(
  actor: Actor,
  rawName: string,
): Promise<CreatedCredential> {
  check(actor);
  const name = rawName.trim();
  if (name.length === 0 || name.length > API_CREDENTIAL_NAME_MAX) {
    return { ok: false, error: `Enter a name of 1 to ${API_CREDENTIAL_NAME_MAX} characters.` };
  }
  const credential = newApiCredential();
  await repo.insertApiCredential(getDb(), {
    organizationId: actor.organizationId,
    name,
    keyHash: credential.hash,
    displayPrefix: credential.displayPrefix,
    createdBy: actor.userId,
  });
  return { ok: true, secret: credential.secret, displayPrefix: credential.displayPrefix };
}

export async function listApiCredentials(actor: Actor) {
  check(actor);
  return await repo.listApiCredentials(getDb(), actor.organizationId);
}

export async function revokeApiCredential(actor: Actor, id: string) {
  check(actor);
  return await repo.revokeApiCredential(getDb(), actor.organizationId, id);
}

/**
 * The actor of an API call: the organization of the credential, with the member role, so a
 * credential reads and creates data but never manages the organization. Null for an unknown or
 * revoked credential.
 */
export async function authenticateApiCredential(
  secret: string,
): Promise<(Actor & { credentialId: string }) | null> {
  const db = getDb();
  const row = await repo.findActiveCredentialByHash(db, hashApiCredential(secret));
  if (!row) {
    return null;
  }
  await repo.touchApiCredential(db, row.id);
  return {
    credentialId: row.id,
    userId: row.createdBy ?? "",
    organizationId: row.organizationId,
    role: "member",
  };
}

export type IdempotentResponse = { status: number; body: unknown };

/** Carries a server error out of the transaction, so that its work rolls back. */
class ServerErrorResponse extends Error {
  readonly response: IdempotentResponse;

  constructor(response: IdempotentResponse) {
    super("The operation returned a server error.");
    this.response = response;
  }
}

function failure(status: number, code: string, message: string): IdempotentResponse {
  return { status, body: { error: { code, message } } };
}

/** Runs a write in one transaction. A server error rolls its work back. */
export async function runWrite(
  operation: (db: Database) => Promise<IdempotentResponse>,
): Promise<IdempotentResponse> {
  try {
    return await withTransaction(async (db) => {
      const result = await operation(db);
      if (result.status >= 500) {
        throw new ServerErrorResponse(result);
      }
      return result;
    });
  } catch (error) {
    if (error instanceof ServerErrorResponse) {
      return error.response;
    }
    throw error;
  }
}

/**
 * Runs `operation` once for an `Idempotency-Key` on one route, per ADR-0303. The operation does all its
 * database work on the given connection, because the work and its response commit together.
 */
export async function runIdempotent(
  scope: repo.IdempotencyScope,
  requestBody: string,
  operation: (db: Database) => Promise<IdempotentResponse>,
): Promise<IdempotentResponse> {
  const requestHash = createHash("sha256").update(requestBody).digest("hex");
  return await runWrite(async (db) => {
    if (!(await repo.tryLockIdempotencyKey(db, scope))) {
      return failure(
        409,
        "request_in_progress",
        "A request with this Idempotency-Key is still running. Retry later.",
      );
    }
    const stored = await repo.findIdempotentResponse(db, scope);
    if (stored && stored.requestHash !== requestHash) {
      return failure(
        422,
        "idempotency_key_reused",
        "This Idempotency-Key was used with another request body.",
      );
    }
    if (stored) {
      return { status: stored.statusCode, body: stored.response };
    }

    const result = await operation(db);
    if (result.status < 500) {
      await repo.storeIdempotentResponse(db, {
        ...scope,
        requestHash,
        statusCode: result.status,
        response: result.body,
      });
    }
    return result;
  });
}
