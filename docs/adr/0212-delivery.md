# ADR-0212: Delivery

- **Status:** Accepted
- **Related:** [ADR-0000](0000-foundations.md), [ADR-0001](0001-documentation-conventions.md), [ADR-0101](0101-source-control-and-ci.md), [ADR-0102](0102-dependency-updates.md), [ADR-0211](0211-self-hosted-mode.md), [ADR-0300](0300-data.md)
- **Decides:** The deployable artifact, the check of the environment at start, the local tiers, the quality gate, how migrations reach production, and no default vulnerability scan.

## Context

This profile is hosted by a provider, per [ADR-0000](0000-foundations.md). A project with `infra/` runs on its own machine instead, per [ADR-0211](0211-self-hosted-mode.md). Providers differ in what they accept: a Git push, a build pack, or a container image. A product changes provider more often than it plans to, and a self-hosted platform runs containers on its own cluster.

Daily work also needs a local database, and a way to run the production artifact before a deploy.

An MVP trades many things for speed, and CI looks like one of them. The evidence says the opposite. The [DORA research](https://dora.dev/capabilities/continuous-integration/) finds that continuous integration gives higher deployment frequency and more stable systems together. Speed and stability are not a trade.

CI has two costs that slow a team:

- **Waiting.** A slow run that blocks a merge makes every change wait. DORA puts the limit for automated tests at about ten minutes.
- **Breakage from the environment.** A run fails for a reason outside the code, and someone repairs the pipeline, not the product. [Studies of CI projects](https://arxiv.org/pdf/2102.06666) report this cost and long runs as its main problems.

A git hook is a gate only on the machine where it is installed. A check that runs only in CI fails after the push, when the author has moved on. A change that passes locally and fails in CI costs a second round trip.

## Decision drivers

1. **Any provider.** The artifact runs on every provider that runs a container, so a change of provider changes no build.
2. **Same build everywhere.** The artifact builds the same way on a laptop and in CI, from the locked inputs.
3. **No daemon in CI.** The checks need no Docker daemon, per [ADR-0101](0101-source-control-and-ci.md).
4. **Safe migrations.** A schema change never races between two instances that start together.

## Considered options

### The artifact

| Option | 1 Any provider | 2 Same build | 3 No daemon | Verdict |
| --- | --- | --- | --- | --- |
| The build of one provider, such as a Git push to Vercel | No. The build lives at the provider | No | Yes | Rejected on drivers 1 and 2 |
| Cloud Native Buildpacks | Yes | The builder image decides the tools | Needs Docker | Rejected on drivers 2 and 3 |
| A `Dockerfile` | Yes | Only when every base image is pinned by digest | Needs Docker | Rejected on driver 3. It stays the fallback for a provider that builds from source |
| **An image that Nix builds with `dockerTools`** | **Yes. It is a plain OCI image** | **Yes. `flake.lock` pins every input** | **Yes** | **Chosen** |

Sources:

- [dockerTools in the nixpkgs manual](https://nixos.org/manual/nixpkgs/stable/#sec-pkgs-dockerTools), [Cloud Native Buildpacks](https://buildpacks.io/).

### When migrations run

| Option | 4 Safe migrations | Verdict |
| --- | --- | --- |
| At application startup | No. Two instances that start together race on the same migration | Rejected |
| **An explicit step before the new image serves traffic** | **Yes. One run, and it fails before the deploy** | **Chosen** |

## Decision

### The artifact

The deployable artifact is the container image that Nix builds as `packages.image` in `flake.nix`:

1. bun2nix installs the locked dependencies of `bun.lock`.
2. Node.js builds Next.js with standalone output.
3. The image runs `server.js` on Node.js as a user without privileges.

Every provider that runs a container runs this image, so a change of provider changes no build. The image holds no environment file and no key. Runtime configuration, such as `DATABASE_URL`, comes from the environment when the container starts.

### The runtime configuration

`src/server/env.ts` holds one Zod schema for every environment variable that the app reads. The schema states the type and the default of each variable. `src/instrumentation.ts` parses it once, at start. A missing, empty, or invalid variable stops the start with one error that names every faulty variable and never shows a value. An empty value counts as not set.

The rest of the code reads typed values through `env()` and never reads `process.env`. The variables that Next.js and Node.js own, such as `NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PHASE`, and `PORT`, stay outside the schema.

The image build sets no variable of the schema. So no module calls `env()` when it loads, and a page or a layout that reads `env()` calls `await connection()` from `next/server` first. It then renders at request time, not during the prerender of the build. A layout's call does not cover its pages. The root `loading.tsx` is a Suspense boundary, so the build prerenders a page apart from its layout. So a page that reads `env()` calls `await connection()` itself.

`GET /api/health/live` answers `200` while the process serves requests. The image health check calls it.

### The local tiers

The `local` environment has two tiers, per the shared terms of [ADR-0001](0001-documentation-conventions.md):

| Tier | Recipes | Runs |
| --- | --- | --- |
| Inner loop | `just db-up`, then `just dev` | `next dev` on the machine, against the PostgreSQL of the dev shell, with its data in `.data/` |
| Full tier | `just full-tier` | A VM in a NixOS test, with PostgreSQL and the two roles of [ADR-0300](0300-data.md). The schema owner applies the migrations, and the production image runs in Podman as the app role |

`.env.example` holds the local database URL. The full tier is the check `full-tier` in `flake.nix`, so `just ci` runs it. In the self-hosted mode, the full tier is the host as one VM, per [ADR-0211](0211-self-hosted-mode.md).

### The database connection

TLS settings live in `DATABASE_URL`, which both `pg` and `dbmate` read. A provider database uses `sslmode=verify-full`. A provider CA certificate is a file that `sslrootcert` names. The local database uses `sslmode=disable`.

### Migrations

A migration runs as an explicit deployment step: `just db-migrate` with the `DATABASE_URL` of the schema owner of the target, per [ADR-0300](0300-data.md). It runs before the new image serves traffic. The application never migrates at startup, because two instances that start together race on the same migration.

### The CI policy

CI keeps the benefit and removes both costs:

| Concern | Policy | Why |
| --- | --- | --- |
| What it runs | `just ci`, which is `nix flake check`: every lint, the tests, the database tests against a PostgreSQL inside the check, the build, the image, and the full tier | One command, so a laptop and CI cannot drift apart |
| Before a push | The `pre-push` hook runs `just ci`. `git push --no-verify` skips it | A failure shows before the push, not after it |
| When | Every push to `master` and every pull request | Every change gets feedback |
| Blocking | Required. CI is a required status check, set as code in `.github/ruleset.json`, and a merge squashes | A red change never reaches `master`. The ten-minute limit keeps the wait short |
| A red run | Fixed before the merge. A red run on `master` from a cause outside the code is fixed before other work | A build that stays red stops being read, per DORA |
| Speed | One job, under ten minutes | The DORA limit for feedback |
| Moving parts | The workflow has one step after setup, `just ci`, per [ADR-0101](0101-source-control-and-ci.md). The checks need no Docker | The pipeline and a laptop run the same commands |
| Deployment | No CD. A deployment is the deploy step of the provider, or a manual step | A deploy pipeline is a second system to keep working |

`.github/workflows/check.yml` implements the policy.

### Vulnerability scan

**No vulnerability scan runs by default.** Renovate keeps the dependencies current, per [ADR-0102](0102-dependency-updates.md). A scan reads a vulnerability database from the network, and `nix flake check` has no network. So a scan is a second CI job, and it fails for a reason that the code did not cause: a newly published fix.

A project that needs a scan adds Trivy to the dev shell and a required `scan` job that runs `trivy fs --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 .`. It records each accepted finding with its reason in `.config/trivyignore.yaml`. It also updates the Supply chain row of its security standing.

## Consequences

Nix builds the image without a Docker daemon, and the full tier runs it in Podman inside a VM. The dev shell runs the local PostgreSQL. No step needs Docker.

The old and the new image both run against the migrated database for a short time. A migration that the old image cannot use causes errors in that window.

## Rules

- The deployable artifact is the image of `packages.image` in `flake.nix`. It runs the Next.js standalone output on Node.js as a user without privileges.
- Runtime secrets come from the environment when the container starts, never during the image build.
- `src/server/env.ts` holds one Zod schema for every environment variable of the app, and `src/instrumentation.ts` parses it at start.
- Code reads the environment only through `env()`. Only the variables of Next.js and Node.js are read from `process.env`.
- An error of the environment names every faulty variable and never shows a value.
- No module calls `env()` when it loads. A page or a layout that reads `env()` calls `await connection()` first, and a layout's call does not cover its pages. `(CI: ci)`
- `GET /api/health/live` returns `200` while the process serves requests.
- A provider database URL uses `sslmode=verify-full`.
- Production migrations run as an explicit deployment step before the new image serves traffic, never at application startup.
- CI runs `just ci` on every push to `master` and on every pull request. The workflow has no other step after setup. `(CI: ci; ref: DORA)`
- No vulnerability scan runs by default. A project that adds one runs Trivy as a required CI job of its own, and records it in its security standing.
- The `pre-push` hook runs `just ci`.
- CI is a required status check, set in `.github/ruleset.json` and applied with `just ruleset`. A merge squashes onto an up-to-date `master`. `(ref: DORA)`
- A CI run finishes in under ten minutes. A slower step is made faster or removed. `(ref: DORA)`
- The database tests in CI run against a PostgreSQL inside the check, never against a shared database.
- No workflow deploys. A deployment uses the deploy step of the provider, or runs by hand.
