# Architecture Decision Records

Each ADR ends with a flat **Rules** section and has a one-sentence **Decides** line in its header. The *Decides* column below is the fastest complete pass over the set.

| ADR | Decides |
| --- | --- |
| [0000](0000-foundations.md) | This repo is a modular monolith on a managed provider, held to fixed principles, with ADRs of one shape and the Apache-2.0 license |
| [0001](0001-documentation-conventions.md) | The house style for every text in the repo: Simple English on the ASD-STE100 model |
| [0002](0002-tool-adoption.md) | Exit cost sorts every tool into three tiers, each tier owes a fixed depth of recorded comparison, and one register lists every tool |
| [0004](0004-periodic-review.md) | The repo reviews itself in seven fixed stages, from a guide in the repo, and each stage removes before it adds |
| [0100](0100-toolchain.md) | Nix with flakes pins every tool and runs every check through tabkit, with the tools on `nixpkgs-unstable` and NixOS machines on stable NixOS |
| [0101](0101-source-control-and-ci.md) | Git hooks and the Actions runner of the forge run `just ci`, cocogitto checks every title, gitleaks blocks secrets, and two files hold the labels |
| [0102](0102-dependency-updates.md) | Renovate proposes every update to `flake.lock`, the language lock files, and the GitHub Actions, and the quality gate decides |
| [0103](0103-tasks.md) | `just` runs every task, and the recipe names `setup`, `format`, `lint`, `test`, `check`, and `ci` are a contract |
| [0104](0104-formatters-and-linters.md) | One formatter for each tracked file type, each with a check, and every tool config in `.config/` |
| [0105](0105-editor.md) | Zed is the supported editor, with committed project settings, and no check depends on an editor |
| [0110](0110-typescript.md) | Node.js runs Next.js and the tests, Bun only installs, Biome and every type-aware Oxlint rule lint the code, and bun2nix locks dependencies |
| [0112](0112-release-and-versioning.md) | This app names each deploy by its git SHA, and a project that releases uses one CalVer line and SemVer for an outside pinner |
| [0202](0202-secrets.md) | No plaintext secret enters a commit, a register holds the home of each credential, and every key of a person has an offline backup |
| [0203](0203-policy-enforcement.md) | Each rule is enforced at one layer, the earliest that its party cannot bypass, review holds the rest, and one table states the security standing |
| [0211](0211-self-hosted-mode.md) | A project with `infra/` runs every service on one owned NixOS machine, with an automatic rollback and off-site backups that the app cannot delete |
| [0212](0212-delivery.md) | The deployable artifact, the check of the environment at start, the local tiers, the quality gate, how migrations reach production, and no default vulnerability scan |
| [0300](0300-data.md) | Where business rules live, how the schema is defined, how migrations are applied, and how personal data is kept |
| [0303](0303-api-contracts-and-lifecycle.md) | The public API: bearer credentials, a contract for each endpoint, a date version in a header, public docs, RFC 9457 errors, idempotent writes, and signed webhooks |
| [0304](0304-identity-and-authorization.md) | Sign-in with Better Auth, the password policy, the storage of API credentials, the tenancy model, the authorization seam, no default security bar, and `security.txt` |
| [0400](0400-frontend.md) | The framework, the rendering strategy, data access from components, and the boundary at which a client component starts |
| [0602](0602-behaviour-requirements.md) | What the app does is a list of EARS requirements with IDs in `docs/requirements/`, a test cites each ID, and tabkit checks the trace |
| [0701](0701-product-design-and-discovery.md) | Design is authored in the repo, and product research is dated evidence with its sources that binds nothing until an ADR cites it |

A new ADR starts from [`_template.md`](_template.md).
