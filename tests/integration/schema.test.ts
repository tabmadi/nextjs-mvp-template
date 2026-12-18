import { is, sql } from "drizzle-orm";
import { getTableConfig, isPgEnum, PgTable } from "drizzle-orm/pg-core";
import { expect, test as it } from "vitest";
import { getDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";

const NUMERIC = /\((?<precision>\d+), (?<scale>\d+)\)/u;

// The migrations are the authority, per ADR-0300. The Drizzle schema must state the same facts.
const values: unknown[] = Object.values(schema);
const tables = values.filter((value): value is PgTable => is(value, PgTable)).map(getTableConfig);

async function lines(query: ReturnType<typeof sql>): Promise<string[]> {
  const { rows } = await getDb().execute<{ line: string }>(query);
  return rows.map((row) => row.line).sort((a, b) => a.localeCompare(b));
}

it("the Drizzle columns match the migrated database", async () => {
  const declared = tables.flatMap(({ name, columns }) =>
    columns.map((column) => {
      // Drizzle writes numeric(20, 4), and PostgreSQL writes numeric(20,4).
      const type = column
        .getSQLType()
        .replace("timestamp with time zone", "timestamptz")
        .replace(NUMERIC, "($<precision>,$<scale>)");
      return [name, column.name, type, column.notNull, column.hasDefault].join(" ");
    }),
  );
  const actual = await lines(sql`
    SELECT concat_ws(' ', c.relname, a.attname,
      replace(format_type(a.atttypid, a.atttypmod), 'timestamp with time zone', 'timestamptz'),
      a.attnotnull::text, (a.atthasdef OR a.attidentity <> '')::text) AS line
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
      AND a.attnum > 0 AND NOT a.attisdropped AND c.relname <> 'schema_migrations'`);
  expect(declared.sort((a, b) => a.localeCompare(b))).toEqual(actual);
});

it("the Drizzle primary keys match the migrated database", async () => {
  const declared = tables.map(({ name, columns, primaryKeys }) => {
    const key = primaryKeys[0]?.columns ?? columns.filter((column) => column.primary);
    return `${name} ${key.map((column) => column.name).join()}`;
  });
  const actual = await lines(sql`
    SELECT c.relname || ' ' || string_agg(a.attname, ',' ORDER BY k.position) AS line
    FROM pg_constraint p
    JOIN pg_class c ON c.oid = p.conrelid
    CROSS JOIN LATERAL unnest(p.conkey) WITH ORDINALITY AS k (attnum, position)
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
    WHERE p.contype = 'p' AND c.relnamespace = 'public'::regnamespace
      AND c.relname <> 'schema_migrations'
    GROUP BY c.relname`);
  expect(declared.sort((a, b) => a.localeCompare(b))).toEqual(actual);
});

it("the Drizzle enums match the migrated database", async () => {
  const declared = values.filter(isPgEnum).map((e) => `${e.enumName} ${e.enumValues.join()}`);
  const actual = await lines(sql`
    SELECT t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS line
    FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname`);
  expect(declared.sort((a, b) => a.localeCompare(b))).toEqual(actual);
});
