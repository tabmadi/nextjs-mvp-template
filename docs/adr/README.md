# Architecture Decision Records

Each ADR ends with a flat **Rules** section and has a one-sentence **Decides** line in its header. The *Decides* column below is the fastest complete pass over the set.

| ADR | Decides |
| --- | --- |
| [0000](0000-foundations.md) | The profile of this repo and its principles, the recipe contract, the shape and the comparisons of an ADR, and the license |
| [0001](0001-documentation-conventions.md) | The house style for every document, comment, and UI string: Simple English on the ASD-STE100 model |
| [0002](0002-tool-adoption.md) | Exit cost sorts every tool into three tiers, each tier owes a fixed depth of recorded comparison, and one register lists every tool |
| [0004](0004-periodic-review.md) | The repo reviews itself in seven fixed stages, from a guide in the repo, and each stage removes before it adds |
| [0100](0100-toolchain.md) | Nix with flakes pins every tool and runs every check through tabkit, with the tools on `nixpkgs-unstable` and NixOS machines on stable NixOS |
| [0101](0101-source-control-and-ci.md) | The git hooks, commit checks, secret scan, issue conventions, labels, and CI gate |
| [0102](0102-dependency-updates.md) | Renovate proposes every update to `flake.lock`, the language lock files, and the GitHub Actions, and the CI gate decides |
| [0103](0103-tasks.md) | `just` runs every task, and the recipe names `setup`, `format`, `lint`, `test`, `check`, and `ci` are a contract |
| [0104](0104-formatters-and-linters.md) | One formatter for each tracked file type, each with a check, and every tool config in `.config/` |
| [0105](0105-editor.md) | Zed is the supported editor, with committed project settings, and no check depends on an editor |
| [0110](0110-typescript.md) | Node.js runs Next.js and the tests, Bun only installs, Biome lints and formats, Oxlint adds three type-aware rules, and bun2nix gives Nix the locked dependencies |
| [0112](0112-release-and-versioning.md) | A repo that releases has one CalVer line derived from Conventional Commits, and SemVer is kept for anything published for an outside party to pin |
| [0202](0202-secrets.md) | No plaintext secret enters a commit, a register holds the home of each credential, and every key of a person has an offline backup |
| [0203](0203-policy-enforcement.md) | Each rule is enforced at the earliest layer that its party cannot bypass, one layer for each class, and review holds the rest |
| [0211](0211-self-hosted-mode.md) | A project with `infra/` runs every service on one owned NixOS machine, with an automatic rollback and off-site backups that the app cannot delete |
| [0212](0212-delivery.md) | The deployable artifact, the check of the environment at start, the local tiers, the CI gate, and how migrations reach production |
| [0300](0300-data.md) | Where business rules live, how the schema is defined, and how migrations are applied |
| [0301](0301-data-lifecycle-privacy.md) | Every stored data category has a class and a retention, personal data is tagged in its schema, and erasure is a repeatable mechanism |
| [0303](0303-api-contracts-and-lifecycle.md) | The public API: bearer credentials, a contract for each endpoint, one error shape, idempotent writes, and signed webhooks |
| [0304](0304-identity-and-authorization.md) | Sign-in with Better Auth, the password policy, the storage of API credentials, the tenancy model, and the authorization seam |
| [0400](0400-frontend.md) | The framework, the rendering strategy, data access from components, and the boundary at which a client component starts |
| [0602](0602-behaviour-requirements.md) | What the app does is a list of EARS requirements with IDs in `docs/requirements/`, a test cites each ID, and tabkit checks the trace |
| [0701](0701-product-design-and-discovery.md) | Product research is dated evidence with its sources, and it binds nothing until an ADR cites it |

A new ADR starts from [`_template.md`](_template.md).
