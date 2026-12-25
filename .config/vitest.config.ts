import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

// Two workers keep the memory of the unit suite near 250 MB, per ADR-0110.
export default defineConfig({
  resolve: {
    alias: {
      "@": path("../src"),
      "server-only": path("../tests/stubs/server-only.ts"),
    },
  },
  test: {
    maxWorkers: 2,
    // The unit suite holds a coverage floor. A floor only rises.
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["**/*.test.{ts,tsx}"],
      thresholds: { lines: 22, statements: 22 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}"],
        },
      },
      // The database tests share one database, so one file runs at a time.
      {
        extends: true,
        test: {
          name: "database",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["./tests/setup.database.ts"],
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
