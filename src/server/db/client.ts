import "server-only";

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

// The pool lives on globalThis so that the module reloads of `next dev` reuse it.
const state = globalThis as typeof globalThis & {
  pool?: Pool | undefined;
  database?: Database | undefined;
};

function getPool(): Pool {
  if (!state.pool) {
    state.pool = new Pool({ connectionString: env().DATABASE_URL });
  }
  return state.pool;
}

export function getDb(): Database {
  state.database ??= drizzle({ client: getPool(), schema });
  return state.database;
}

export async function withTransaction<T>(operation: (db: Database) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    const result = await operation(drizzle({ client, schema }));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    // A client whose rollback failed is in an unknown state, so the pool discards it.
    client.release(broken);
  }
}

export async function closeDatabase(): Promise<void> {
  const { pool } = state;
  state.pool = undefined;
  state.database = undefined;
  await pool?.end();
}

// An insert with `returning()` gives back one row for each row that it writes. No row means the write did not happen.
export function insertedRow<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) {
    throw new Error("the insert returned no row");
  }
  return row;
}
