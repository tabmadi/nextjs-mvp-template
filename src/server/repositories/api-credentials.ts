import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type Database, insertedRow } from "../db/client";
import { type ApiCredential, apiCredentials, idempotencyKeys } from "../db/schema";

export async function insertApiCredential(
  db: Database,
  values: {
    organizationId: string;
    name: string;
    keyHash: string;
    displayPrefix: string;
    createdBy: string;
  },
): Promise<ApiCredential> {
  return insertedRow(await db.insert(apiCredentials).values(values).returning());
}

export async function listApiCredentials(
  db: Database,
  organizationId: string,
): Promise<ApiCredential[]> {
  return await db
    .select()
    .from(apiCredentials)
    .where(eq(apiCredentials.organizationId, organizationId))
    .orderBy(desc(apiCredentials.createdAt));
}

export async function revokeApiCredential(
  db: Database,
  organizationId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .update(apiCredentials)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(apiCredentials.id, id),
        eq(apiCredentials.organizationId, organizationId),
        isNull(apiCredentials.revokedAt),
      ),
    )
    .returning({ id: apiCredentials.id });
  return rows.length === 1;
}

/** Finds an active credential by the hash of its secret. The unique index makes it one lookup. */
export async function findActiveCredentialByHash(
  db: Database,
  keyHash: string,
): Promise<ApiCredential | undefined> {
  const [row] = await db
    .select()
    .from(apiCredentials)
    .where(and(eq(apiCredentials.keyHash, keyHash), isNull(apiCredentials.revokedAt)))
    .limit(1);
  return row;
}

/** Records use at most once a minute, so each request does not write. */
export async function touchApiCredential(db: Database, id: string): Promise<void> {
  await db
    .update(apiCredentials)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(apiCredentials.id, id),
        sql`(${apiCredentials.lastUsedAt} IS NULL OR ${apiCredentials.lastUsedAt} < now() - interval '1 minute')`,
      ),
    );
}

export type IdempotencyScope = { organizationId: string; route: string; key: string };

/** Locks a key until the transaction ends. Returns false when another transaction holds the lock. */
export async function tryLockIdempotencyKey(
  db: Database,
  { organizationId, route, key }: IdempotencyScope,
): Promise<boolean> {
  const name = JSON.stringify([organizationId, route, key]);
  const { rows } = await db.execute<{ locked: boolean }>(
    sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${name}, 0)) AS locked`,
  );
  return rows[0]?.locked === true;
}

export async function findIdempotentResponse(
  db: Database,
  { organizationId, route, key }: IdempotencyScope,
) {
  const [row] = await db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.organizationId, organizationId),
        eq(idempotencyKeys.route, route),
        eq(idempotencyKeys.key, key),
      ),
    )
    .limit(1);
  return row;
}

export async function storeIdempotentResponse(
  db: Database,
  values: typeof idempotencyKeys.$inferInsert,
): Promise<void> {
  await db.insert(idempotencyKeys).values(values);
}
