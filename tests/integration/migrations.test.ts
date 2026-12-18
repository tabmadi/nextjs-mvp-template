import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test as it } from "vitest";

// pg_dump writes a random token in these lines.
const RESTRICT = /^\\(?:un)?restrict .*$/gmu;

// Each migration runs, rolls back, and runs again in its own database, per ADR-0300.
const url = new URL(String(process.env["TEST_DATABASE_URL"]));
url.pathname += "_rollback";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "migrations-"));
  mkdirSync(join(folder, "applied"));
  dbmate("drop");
  dbmate("create");
});
afterEach(() => {
  dbmate("drop");
  rmSync(folder, { recursive: true });
});

function run(command: string, args: string[]): string {
  return execFileSync(command, args, {
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: url.href, DBMATE_NO_DUMP_SCHEMA: "true" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function dbmate(command: string) {
  run("dbmate", ["--migrations-dir", join(folder, "applied"), command]);
}

function schema(): string {
  const dump = run("pg_dump", [
    "--schema-only",
    "--no-owner",
    "--exclude-table=schema_migrations",
    url.href,
  ]);
  return dump.replace(RESTRICT, "");
}

function checkRollback(source: string): number {
  const files = readdirSync(source)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const before = schema();
    copyFileSync(join(source, file), join(folder, "applied", file));
    dbmate("up");
    const after = schema();
    dbmate("rollback");
    expect(schema(), `${file}: the rollback does not restore the schema`).toBe(before);
    dbmate("up");
    expect(schema(), `${file}: the second run gives another schema`).toBe(after);
  }
  return files.length;
}

it("every migration rolls back and runs again", () => {
  expect(checkRollback("db/migrations")).toBeGreaterThan(0);
});

it.each([
  ["leaves a type behind", "CREATE TABLE a (); CREATE TYPE b AS ENUM ('x');", "DROP TABLE a;"],
  ["has an empty rollback", "CREATE TABLE a ();", ""],
  ["has a rollback that fails", "CREATE TABLE a ();", "DROP TABLE b;"],
  ["fails to run", "CREATE TABLE a (b no_such_type);", "DROP TABLE a;"],
])("the check rejects a migration that %s", (_name, up, down) => {
  const source = join(folder, "source");
  mkdirSync(source);
  writeFileSync(
    join(source, "20260101000000_a.sql"),
    `-- migrate:up\n${up}\n-- migrate:down\n${down}\n`,
  );
  expect(() => checkRollback(source)).toThrow();
});
