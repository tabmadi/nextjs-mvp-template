# TPL-0000: Template contract

- **Status:** Accepted
- **Decides:** Which files are the template and which are the project, how a project is made and updated, and what the template may hold.

## Context

This repo is a template for a Next.js modular monolith. A project made from it copies its files, and the copies do not link back. So every sentence in a copied file must stay true in the project. A sentence that names the template or another repo turns false in the copy.

A copy also ages. The template gets fixes and new rules after the copy, and a project that never hears of them drifts. A project needs to know which version it came from, and to take a later change as a change it can review.

This repo starts from [github-project-template](https://github.com/tabmadi/github-project-template) and adds the Next.js stack and its full ADR set. The [templates](https://github.com/tabmadi/templates) repo keeps the templates of the same size in step.

## Decision

### Two scopes

| Scope | Holds | In a project |
| --- | --- | --- |
| Project | Every file outside `template/`, written in the voice of the project | Copied |
| Template | The `template/` folder: this ADR, the agent hints, the shared-file list, the update guide, and the template checks and outputs | Not copied |

`flake.nix` loads `template/scope.nix` when it exists. That file imports the template module of tabkit and sets its description and welcome text. The module adds the template checks and the `templates` output. A project has no `template/` folder, so it adds nothing.

### Making a project

`nix flake new -t github:tabmadi/nextjs-mvp-template <dir>` copies the project scope. Its welcome text lists the first steps, and the first step is `just template-pin` with the commit of the copy. The next step renames the package in `package.json`.

GitHub's template button copies every file, `template/` included. In that copy, `just init` finds the template commit whose tree matches the first commit, and pins it. It then prints the same first steps and removes `template/`.

The hosting mode decides whether a project keeps `infra/`, per [TPL-0001](0001-hosting-modes.md). `#self-hosted` after the template address selects the self-hosted mode, and `just init` asks for it.

### Taking a later change

`flake.nix` has an input named `template`, which is not a flake. `flake.lock` pins it to one commit of the template. That commit is the version of the template that the project is on.

`template/shared.txt` lists the files that a project keeps identical to the template. A project reads the list from the pinned input, never from a copy of its own.

| Recipe | Does |
| --- | --- |
| `just template-pin <rev>` | Pins the `template` input to one commit |
| `just template-drift` | Lists each shared file that differs from the pinned commit |
| `just template-sync` | Copies each shared file that differs from the pinned commit |

Renovate proposes each new commit of the template as an update of `flake.lock`, per ADR-0102. A change outside the shared files follows `template/UPDATE.md` of the pinned commit, and keeps every choice that the project made.

The update starts and ends with `tabkit template-drift`, which compares every file of the project with every version in the history of the template. So a change that an earlier update missed shows again, and the pin cannot hide it. The full check runs only in an update. A project is free to stay on its version, so no gate of the project runs it, and a project holds no file for it.

### What this template holds

The sample code shows the structure, not a feature set. A project replaces the sample `notes` module with its own modules, and keeps the accounts.

A dependency added here is a dependency of every project. So the template adds one only when the template itself needs it.

Its project ADRs are the full set in [docs/adr](../../docs/adr/README.md).

## Consequences

A lesson from a project enters the template as a rule with its own reason. It never names the project.

The root `README.md` describes the template. A new project rewrites it, and the welcome text says so.

A project that pins the template fetches it once into the Nix store, and the drift check reads it from there.

## Rules

- Every file that a project must not inherit lives in `template/`.
- A copied file holds no history of the template: no date of a check, no log, and no changelog. Git holds that history, and a project never copies git.
- A file outside `template/` never links into it. `(CI: lint-scope)`
- A project doc never names another repo or speaks as the template. `(CI: lint-scope)`
- The template adds a dependency only when the template itself needs it.
- A change to a shared project ADR starts in github-project-template and goes to every template of the same size in one pass. This template is of the platform size.
- `template/shared.txt` lists every file that a project keeps identical to the template.
- A project pins the template as the input `template` of `flake.nix`, and `flake.lock` holds the commit.
- A project takes a change of a shared file with `just template-sync`, and any other change with `template/UPDATE.md`.
- An update starts and ends with `tabkit template-drift`. No gate of a project runs it.
