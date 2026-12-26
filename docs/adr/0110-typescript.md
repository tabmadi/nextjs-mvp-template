# ADR-0110: TypeScript

- **Status:** Accepted
- **Related:** [ADR-0002](0002-tool-adoption.md), [ADR-0100](0100-toolchain.md), [ADR-0104](0104-formatters-and-linters.md)
- **Decides:** Node.js runs Next.js and the tests, Bun only installs, Biome and every type-aware Oxlint rule lint the code, and bun2nix locks dependencies.

## Context

The shared toolchain of [ADR-0100](0100-toolchain.md) holds no language. This ADR adds the tools of TypeScript and Next.js: the runtime, the package manager and the test runner, the linter and the formatter, and how Nix gets the dependencies of `bun.lock`.

## Decision drivers

1. **The documented runtime.** Production runs Next.js on the runtime that Next.js documents and tests.
2. **Fast loop.** Install and tests take seconds.
3. **Few tools.** One tool for several jobs where it can.
4. **Stable.** The tool has a stable release.
5. **Pinned.** The tool comes from `nixpkgs`, and a build gets the locked dependencies without network.

## Considered options

### The runtime of Next.js

| Option | 1 The documented runtime | Verdict |
| --- | --- | --- |
| Bun | No. Next.js documents Node.js. A pilot measured Bun 1.3 fail to load the Next.js 16.3 runtime, and Bun 1.4 load it | Rejected on driver 1 |
| Deno | No | Rejected on driver 1 |
| **Node.js 26, the Active LTS line since October 2026** | **Yes** | **Chosen** |

Sources:

- Next.js runs on Node.js: [Next.js deploying](https://nextjs.org/docs/app/getting-started/deploying).
- The measurement of Bun 1.3 and 1.4 is our own, on a private pilot project. It has no public source.

### The package manager and the test runner

| Option | 2 Fast loop | 3 Few tools | Verdict |
| --- | --- | --- | --- |
| npm or pnpm, with Vitest | Slower install | Two tools | Rejected on drivers 2 and 3 |
| Bun, with `bun:test` | Yes | One tool | Rejected. Tests would run on another runtime than the deployed app |
| **Bun as the installer, with Vitest on Node.js** | **Yes** | **Two tools** | **Chosen. Tests run on the runtime of the deployed app** |

Sources:

- [Bun install](https://bun.sh/docs/cli/install), [Vitest](https://vitest.dev/guide/).

### The linter and the formatter

| Option | 3 Few tools | 4 Stable | Verdict |
| --- | --- | --- | --- |
| ESLint with `eslint-config-next`, and Prettier | Two tools, two configs, and a graph of plugins | Yes | Rejected on driver 3 |
| oxlint and oxfmt | Two tools | oxlint 1.0 since June 2025. oxfmt is in beta | Rejected on driver 4 |
| **Biome, with its `next` and `react` domains** | **One tool for TypeScript, JavaScript, and CSS** | **Yes** | **Chosen** |

Sources:

- [Biome domains](https://biomejs.dev/linter/domains/), [Oxlint v1.0 stable](https://oxc.rs/blog/2025-06-10-oxlint-stable), [Oxfmt beta](https://oxc.rs/blog/2026-02-24-oxfmt-beta).

### The type-aware rules

A query of Drizzle runs only when the code awaits it. A write without `await` saves nothing and raises no error, and the TypeScript compiler accepts it. Both linters received the same planted mistakes.

| Option | Promises of the app | A Drizzle query without `await` | 4 Stable | Verdict |
| --- | --- | --- | --- | --- |
| Biome only, with its nursery rules | Found | Not found | No. Each rule is in the nursery group | Rejected. It misses the mistake that loses data |
| typescript-eslint | Not tested | Not tested | Yes | Rejected on driver 3. It adds ESLint and its plugins |
| **Oxlint with tsgolint, every type-aware rule** | **Found** | **Found** | **Yes. The package is in `nixpkgs`** | **Chosen. Biome keeps every other rule and the format** |

Sources:

- [Oxlint type-aware linting](https://oxc.rs/docs/guide/usage/linter/type-aware), [typescript-eslint](https://typescript-eslint.io/rules/no-floating-promises/).
- The comparison is our own. It has no public source.

### The dependencies in Nix

| Option | 5 Pinned | Verdict |
| --- | --- | --- |
| A fixed-output derivation that runs `bun install` | One hash for all of `node_modules` | Rejected. The hash tells nothing about what changed |
| **bun2nix, which writes `bun.nix` from `bun.lock`** | **One hash for each package** | **Chosen** |

Sources:

- [bun2nix](https://github.com/nix-community/bun2nix).

## Decision

TypeScript is the language of the repo, so no other language is compared, and TypeScript has no runner-up, per [ADR-0002](0002-tool-adoption.md).

Node.js runs Next.js in development, in the build, and in production. Vitest runs the tests on Node.js, with at most two workers. Bun only installs the dependencies. The dev shell takes Bun from tabkit and `nodejs_26` from `nixpkgs`, and `packageManager` in `package.json` names the same Bun version.

Biome is both the linter and the formatter, for TypeScript, JavaScript, and CSS. Its `next` and `react` domains cover the rules of the framework. dprint keeps JSON, per [ADR-0104](0104-formatters-and-linters.md).

| File type | Formatter |
| --- | --- |
| TypeScript, JavaScript, and CSS | Biome |

Biome reads a config in `.config/` only with `--config-path .config`, and only when the config excludes `.config` from its own files. Biome does not support this layout officially. If a release breaks it, the config moves back to the root.

Next.js reads `next.config.ts`, and its PostCSS step reads `postcss.config.mjs`, only at the root. So both stay at the root, per [ADR-0104](0104-formatters-and-linters.md). Vitest reads `.config/vitest.config.ts` through `--config` in every recipe and check.

Oxlint runs every type-aware rule that the pinned tsgolint knows, from `.config/oxlint.json`. `prefer-readonly-parameter-types` is off, because it flags each parameter of a mutable library type, such as `Request` or a Drizzle row. In `tests/`, the `no-unsafe-*` rules, `require-await`, and `promise-function-async` are off, because a test reads untyped JSON and stubs async work. `return-await` is `always`, so it agrees with the `useAwait` rule of Biome. `children` is a `ReactNode`, which includes a promise. So an async layout returns `<>{children}</>`, never `return await children`. Oxlint reads only `src` and `tests`. It also ignores `node_modules` and `.next` at every depth, because a build in the Nix sandbox has no Git files to read ignore rules from. Type information for build output can use all the memory of a machine. So `just lint-types` uses one thread and limits each process to 8 GiB of address space.

The `package.json` scripts only call the `just` recipes. A new command is a recipe in `justfile`, not a script.

The build and the checks need the dependencies, and the Nix sandbox has no network. So `bun2nix` writes `bun.nix` from `bun.lock`, and a hook fails when they differ. The fonts come from the `geist` package, because `next/font/google` downloads them at build time.

`next typegen` and `next build` both write `.next/`, so `just check` runs its steps in order.

Sources:

- Biome does not support a config in `.config/`: [biomejs/biome#13263](https://github.com/biomejs/biome/issues/13263).

## Consequences

- The rule set of Biome is narrower than the rule set of ESLint. The `next` domain of Biome covers the Next-specific rules of `eslint-config-next`, but not one for one.
- Next.js generates route types into `.next/types`. So `tsc --noEmit` fails on a clean checkout until `next typegen` runs. `lint-ts` runs it first.
- Vitest uses more memory than `bun:test`. The limit of two workers keeps the unit suite small.
- A dependency change also changes `bun.nix`. `just bun-nix` writes it.

## Rules

- Oxlint runs every type-aware rule that the pinned tsgolint knows. A rule that is off has its reason in this ADR. It runs only through `just lint-types`, with its ignore patterns and its memory limit. `(CI: lint-ts)`
- `tsconfig.json` sets `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, and `verbatimModuleSyntax`. `(CI: lint-ts)`
- Biome runs the preset `all`, and a warning fails the gate. `(CI: lint-ts)`
- A Drizzle query is awaited or returned. `(CI: lint-ts)`
- Node.js runs Next.js and the tests. Bun only installs.
- Vitest runs with at most two workers.
- A Biome rule is disabled by name with a reason in `.config/biome.jsonc`. `(CI: lint-ts)`
- Every Biome call passes `--config-path .config`, and the config excludes `.config` from its files.
- `next.config.ts` and `postcss.config.mjs` are the only tool configs of this ADR at the root. Every Vitest call passes `--config .config/vitest.config.ts`.
- `bun.nix` matches `bun.lock` in every commit.
