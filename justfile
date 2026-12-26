# Every task, per ADR-0103. A recipe that calls a tool runs only inside the dev shell of flake.nix.

set shell := ["bash", "-euo", "pipefail", "-c"]
set dotenv-load

import? 'template/justfile'
import? 'infra/justfile'

# List the recipes
default:
    @just --list

# Build the dev shell, install the locked dependencies, and install the git hooks
setup:
    nix develop --command bun install --frozen-lockfile

# Fetch every tool of the dev shell now, before work offline. Otherwise each one is fetched on its first use
tools-fetch: in-shell
    tabkit-tools fetch

# Run the app against the local database: the inner loop, per ADR-0212
dev: in-shell rapidoc
    bun run next dev

# Production build, as standalone output
build: in-shell rapidoc
    bun run next build
    cp -r .next/static .next/standalone/.next/static
    if [ -d public ]; then cp -r public .next/standalone/public; fi

# Serve the production build
start: in-shell
    NODE_ENV=production node .next/standalone/server.js

# Print a new random AUTH_SECRET
auth-secret: in-shell
    node --eval "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"

# Write bun.nix again from bun.lock. Run it after each dependency change
bun-nix: in-shell
    bun2nix -o bun.nix
    nixfmt bun.nix

# Run Renovate over this repository, per ADR-0102. The renovate workflow calls it
ci-renovate: in-shell
    nix run --inputs-from . nixpkgs#renovate

# The local PostgreSQL of the dev shell, per ADR-0212. Its port leaves 5432 free for any other PostgreSQL.
pg_dir := ".data/postgres"
pg_port := "5434"
pg := "-h 127.0.0.1 -p " + pg_port + " -U app"

# Start the local PostgreSQL, with its data in .data/postgres, and create the development database
db-up: in-shell
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -d {{ pg_dir }} ]; then
        mkdir -p .data
        LC_ALL=C initdb -D {{ pg_dir }} -U app --auth=trust --locale=C --encoding=UTF8 >/dev/null
    fi
    if ! pg_ctl -D {{ pg_dir }} status >/dev/null; then
        pg_ctl -D {{ pg_dir }} -w -l .data/postgres.log -o "-p {{ pg_port }} -k $PWD/.data -c listen_addresses=127.0.0.1" start >/dev/null
    fi
    psql {{ pg }} -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'app_development'" | grep -q 1 || createdb {{ pg }} app_development
    echo "PostgreSQL runs on port {{ pg_port }}."

# Stop the local PostgreSQL and keep its data
db-down: in-shell
    if pg_ctl -D {{ pg_dir }} status >/dev/null; then pg_ctl -D {{ pg_dir }} -w stop >/dev/null; fi

# Apply pending migrations
db-migrate: in-shell
    dbmate up

# Create a migration: just db-new <name>
db-new name: in-shell
    dbmate new {{ name }}

# Run the full tier: the production setup in a VM, with an empty database. `just ci` runs it too
full-tier:
    nix build .#checks.x86_64-linux.full-tier --no-link --print-build-logs

# Run the unit tests, with the coverage floor of .config/vitest.config.ts
test *args: in-shell
    NODE_OPTIONS=--conditions=react-server node node_modules/vitest/vitest.mjs run --config .config/vitest.config.ts --project unit --coverage {{ args }}

# Make an empty test database in the local PostgreSQL
db-test-up: db-up
    dropdb {{ pg }} --if-exists app_test
    createdb {{ pg }} app_test

# Remove the test database
db-test-down: in-shell
    if pg_ctl -D {{ pg_dir }} status >/dev/null; then dropdb {{ pg }} --if-exists app_test; fi

# Run the database tests against TEST_DATABASE_URL, after the migrations
test-integration *args: in-shell
    test -n "${TEST_DATABASE_URL:-}" || { echo "TEST_DATABASE_URL is not set. Copy .env.example to .env." >&2; exit 1; }
    dbmate --env TEST_DATABASE_URL up
    NODE_OPTIONS=--conditions=react-server node node_modules/vitest/vitest.mjs run --config .config/vitest.config.ts --project database {{ args }}

# Biome, the TypeScript compiler after the route types, and the type-aware rules of Oxlint, per ADR-0110
lint-ts: in-shell
    bun run next typegen
    biome check --config-path .config --error-on-warnings .
    bun run tsc --noEmit
    just lint-types

# The type-aware rules of Oxlint. The memory limit and the ignore patterns keep it away from build output
lint-types: in-shell
    ulimit -v 8388608; oxlint --type-aware --threads=1 --config .config/oxlint.json --deny-warnings --ignore-pattern '**/node_modules/**' --ignore-pattern '**/.next/**' src tests

# Prose, comments, and ADRs, per ADR-0001
lint-prose: in-shell
    tabkit check

# Markdown structure and formatting, per ADR-0001
lint-md: in-shell
    rumdl check .

# Scan the working tree for committed secrets
lint-secrets: in-shell
    gitleaks dir . --config .config/gitleaks-local.toml --no-banner

# Scan the whole git history for secrets, per ADR-0202. It needs every commit, so `just ci` runs it outside the sandbox.
# It takes gitleaks from the lock of the flake, so the pre-push hook runs it outside the dev shell too.
lint-secrets-history:
    nix shell --inputs-from . nixpkgs#gitleaks --command gitleaks git --config .config/gitleaks.toml --gitleaks-ignore-path .config/gitleaksignore --redact --no-banner

# JSON, JSONC, TOML, and YAML format, per ADR-0104
lint-data: in-shell
    dprint check

# Nix format, per ADR-0104
lint-nix: in-shell
    nixfmt --check $(git ls-files '*.nix')

# justfile format, per ADR-0104
lint-just:
    just --fmt --check

# Run every linter
lint: lint-ts lint-prose lint-md lint-secrets lint-data lint-nix lint-just

# Apply every formatter and every safe lint fix
format: in-shell
    biome check --config-path .config --write .
    rumdl check --fix .
    nixfmt $(git ls-files '*.nix')
    dprint fmt
    just --fmt

# The fast gate: run it before you finish a change. The steps run in order, because next typegen and next build both write .next/
check: lint test build

# Run what CI runs: the history scan for secrets, then every check of flake.nix in the Nix sandbox, the database tests and the image included
ci: lint-secrets-history
    nix flake check --print-build-logs --max-jobs auto

# Push what CI built to the binary cache, per ADR-0101. Without NIX_CACHE_URL it does nothing
cache-push: in-shell
    nix-cache-push

# Make the labels of the forge match .github/labels.yml and .github/labels.extra.yml, per ADR-0101. It deletes every other label
labels: in-shell
    tabkit-labels --prune

# Make the ruleset of master on GitHub match .github/ruleset.json, per ADR-0212
ruleset: in-shell
    tabkit-ruleset

# The pull request title, which becomes the squash commit, per ADR-0101
lint-pr-title: in-shell
    if [[ "$PR_TITLE" =~ \#[0-9] ]]; then echo "error: the pull request title names an issue. Link the issue in the body, per ADR-0101." >&2; exit 1; fi
    git config user.name "$GITHUB_ACTOR"
    git config user.email "$GITHUB_ACTOR@users.noreply.github.com"
    cog --config .config/cog.toml verify "$PR_TITLE"

# Rebuild the common-password hashes from a local copy of a list in frequency order, per ADR-0304. It needs no network.
# The file holds the SHA-1, in lowercase hex, of each lowercased password, so the repo holds no password in clear text
common-passwords file: in-shell
    LC_ALL=C awk 'length($0) >= 12 && /^[ -~]+$/ { p = tolower($0); if (!seen[p]++) { print p; if (++n == 10000) exit } }' "{{ file }}" | while IFS= read -r p; do printf '%s' "$p" | sha1sum | cut -c1-40; done | jq -R . | jq -s -c . > src/server/domain/common-passwords.json

# Write the files that follow a dependency change, per ADR-0102
deps-sync: bun-nix

# Pin the template that this repo came from to one commit, per ADR-0102
template-pin rev: in-shell
    tabkit-template pin {{ rev }}

# List each shared file that differs from the pinned template, per ADR-0102
template-drift: in-shell
    tabkit-template drift

# Copy each shared file that differs from the pinned template, per ADR-0102
template-sync: in-shell
    tabkit-template sync

# Copy the RapiDoc file of the pinned package into public/, where /docs/api loads it, per ADR-0303
[private]
rapidoc: in-shell
    mkdir -p public
    cp node_modules/rapidoc/dist/rapidoc-min.js public/

[private]
in-shell:
    @test -n "${IN_NIX_SHELL:-}" || { echo "Enter the dev shell first: run nix develop, or allow direnv." >&2; exit 1; }
