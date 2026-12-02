# ADR-0300: Data and domain

- **Status:** Accepted
- **Decides:** Where business rules live, how the schema is defined, and how migrations are applied.

## Context

In Next.js, one function can open a database connection and render a component. So by default, business rules spread across route handlers, server actions, and components. Such code cannot be tested without a request, and it cannot be extracted without a rewrite.

The JavaScript ecosystem has no canonical ORM. It solves typing with types generated from a schema, not with accessors built at runtime. Drizzle has that shape: the schema is TypeScript, and the row types are inferred from it.

## Decision drivers

1. **Types from the schema.** Row types come from one definition, never written by hand.
2. **Plain SQL migrations.** A migration is SQL that a reader can review, apply forward and back, and run from any language.
3. **Thin layer.** The data layer adds no engine or process beside the app.
4. **Extractable rules.** The business rules move to a service without a rewrite.
5. **Exact money.** A balance is exact to the smallest unit.

## Considered options

### The data access

| Option | 1 Types from the schema | 3 Thin layer | Verdict |
| --- | --- | --- | --- |
| Prisma | Yes, from its own schema language | A generated client and its own engine | Rejected on driver 3 |
| Kysely | Types written by hand or generated from the database | Yes, a query builder only | Rejected on driver 1 |
| `pg` with raw SQL | No | Yes | Rejected on driver 1 |
| **Drizzle** | **Yes. The schema is TypeScript, and the row types are inferred** | **Yes. SQL-like queries with no engine** | **Chosen** |

Sources:

- [Drizzle](https://orm.drizzle.team/docs/overview), [Prisma](https://www.prisma.io/docs/orm/overview/introduction/what-is-prisma), [Kysely](https://kysely.dev/docs/intro).

### The migrations

| Option | 2 Plain SQL | Verdict |
| --- | --- | --- |
| `drizzle-kit migrate` | SQL generated from the schema, forward only | Rejected. A down migration and a reviewed SQL file are the point |
| Prisma Migrate | SQL tied to Prisma | Rejected on driver 2 |
| Atlas | Declarative, with a plan from the schema | Rejected. A second schema language for this size of app |
| **dbmate** | **Plain SQL, forward and back, one small binary** | **Chosen. The migrations stay usable from any language** |

Sources:

- [dbmate](https://github.com/amacneil/dbmate), [Drizzle migrations](https://orm.drizzle.team/docs/migrations), [Atlas](https://atlasgo.io/).

### The structure and the money

| Option | 4 Extractable rules | 5 Exact money | Verdict |
| --- | --- | --- | --- |
| Rules inside handlers and actions | No | Not applicable | Rejected |
| Money as a floating-point number | Not applicable | No | Rejected |
| Money as integer cents | Not applicable | Yes, for one currency scale | Rejected. A currency with another scale needs a second rule |
| Arithmetic on decimal strings | Not applicable | No. `"9" > "10"` is true, and `"5.00" + "1.00"` is `"5.001.00"` | Rejected on driver 5 |
| `decimal.js` | Not applicable | Only with care. Its default precision of 20 digits rounds a larger sum | Rejected on driver 5 |
| **Four layers with a pure domain, money as `numeric`, and `bigint` for arithmetic** | **Yes** | **Yes, to four decimal places** | **Chosen** |

## Decision

The code has four layers. Each one calls only the layers below it in the table.

| Layer | Path | Holds | Does not import |
| --- | --- | --- | --- |
| Transport | `src/app/`: pages, route handlers, server actions | Input parsing and the mapping of results to responses | Repositories or the database client |
| Services | `src/server/services/` | The steps of one use case: domain checks, then repositories | Next.js request or response types |
| Repositories | `src/server/repositories/` | Database reads and writes | Business rules |
| Domain | `src/server/domain/` | Business rules as pure functions, with their own input types | React, a database client, a request type, or anything in `src/server/db/` |

Vitest tests the domain with no fixtures. The notes example shows each layer once.

`src/server/db/` holds the Drizzle schema and the client. Row types are inferred from the schema with `$inferSelect` and `$inferInsert`. They are never written by hand.

`getDb()` in `src/server/db/client.ts` opens a `pg` pool on the first database call. An import or a build opens no connection. The app server runs on Node.js, so the client uses no Bun-only module. Services, repositories, and the client import `server-only`.

`withTransaction` runs one operation on one client. Every repository in the operation receives the transaction database. It commits on success and rolls back on failure.

Database tests live in `tests/integration/` and run against `TEST_DATABASE_URL`, never against `DATABASE_URL`. `just test-db` runs them, and `just ci` runs them against a PostgreSQL inside the check.

Money is a Postgres `numeric` column and a decimal string on the wire and between modules. It is never a floating-point number. Only a calculation in `src/server/domain/` uses another form: a `bigint` of 1/10000 units.

Four decimal places cover the minor unit of every ISO 4217 currency, and a unit price can need more places than its currency. The code parses a decimal string before a calculation and rejects an amount with more than four decimal places. It never rounds an input without an error. A calculation names its rounding, and the parts of a split always add up to the whole. A balance is a debt to a customer, so it moves exactly to any final product, per [ADR-0000](0000-foundations.md).

Biome `noRestrictedImports` holds the purity rule of the domain. The rule `money/typescript` of tabkit holds the money rule, through `.config/tabkit.toml`.

Migrations are plain SQL that `dbmate` applies, forward and back. The Drizzle schema and the migrations state the same facts twice. The migrations are the authority, because the application meets the database at runtime. `tests/integration/schema.test.ts` compares the two. It compares the columns, their types, whether each can be null or has a default, the primary keys, and the enums.

`tests/integration/migrations.test.ts` runs each migration, rolls it back, and runs it again in its own database. The schema must match at each step. `pg_dump` must be at least the major version of the test server.

## Consequences

The rollback test compares schemas, not data. A rollback can restore a column without its values.

The schema test does not compare foreign keys, unique constraints, indexes, checks, or the value of a default. A person keeps those in step. A difference in the facts that it compares fails `just ci`.

The seam costs an indirection on every write path. That cost pays for the extraction in [ADR-0000](0000-foundations.md). The cost is justified only if the purity rule holds with no exception.

## Rules

- A file in `src/server/domain/` imports neither React, nor a database client, nor a request type, nor anything in `src/server/db/`. `(CI: lint-ts)`
- A route handler or server action holds no business rule. It calls a service.
- A service holds no Next.js request or response type. A repository holds no business rule.
- Row types are inferred from the Drizzle schema. No row interface is written by hand.
- Money is `numeric` in Postgres, and a decimal string on the wire and between modules. No floating-point type holds money. `(CI: lint-prose)`
- Money arithmetic and comparison use a `bigint` of 1/10000 units, in `src/server/domain/`. No code compares or adds decimal strings.
- Database connections are lazy and use a Node.js driver. No import opens a connection.
- All repositories in one transaction receive the same transaction database.
- Database tests run only against `TEST_DATABASE_URL`.
- A schema change ships with its migration in the same commit. `(CI: ci)`
- Migrations are plain SQL that `dbmate` applies, and every migration is reversible. `(CI: ci)`
