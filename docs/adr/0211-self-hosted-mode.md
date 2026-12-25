# ADR-0211: Self-hosted mode

- **Status:** Accepted
- **Related:** [ADR-0000](0000-foundations.md), [ADR-0100](0100-toolchain.md), [ADR-0212](0212-delivery.md)
- **Decides:** A project with `infra/` runs every service on one owned NixOS machine, with an automatic rollback and off-site backups that the app cannot delete.

## Context

[ADR-0000](0000-foundations.md) puts this repo on a managed provider, so nobody on the team runs a machine. Some products must run on a machine that they own, for cost, for data residency, or because a customer asks for it. The app, the data, and the decisions of the product stay the same. Only the delivery differs.

A project has the self-hosted mode when it has the `infra/` folder. A project without `infra/` runs on a provider, per [ADR-0212](0212-delivery.md).

This mode is the smallest step away from a provider. It keeps the operations that a provider did, and adds nothing that a provider does not need. One machine without an orchestrator is its limit. A product that needs more than one machine, Kubernetes, or isolation between its own parts has outgrown this repo.

The host has one app and one database. The app holds the credentials of the data, so a broken app reaches the data under any isolation. What a broken app must not reach is the copy that restores the data: the backups.

## Decision drivers

1. **Same app.** The app, the migrations, and the tests do not change between the modes.
2. **Small operations.** One person runs the machine as a side task, on any Linux server or VPS, with nothing to size by hand.
3. **Safe deploy.** A deploy that breaks SSH or the network rolls back with no action from a person.
4. **One toolchain.** The lock of `flake.nix` pins the host, as it pins the app.
5. **Recoverable data.** A broken app or a lost machine loses at most one minute of committed data.
6. **Tested in CI.** `just ci` boots the host and checks that it serves.

## Considered options

| Option | 2 Small operations | 3 Safe deploy | 4 One toolchain | 6 Tested in CI | Verdict |
| --- | --- | --- | --- | --- | --- |
| Docker Compose on a Linux machine | Yes | No. A broken deploy needs a person | No. The machine has its own packages and updates | Partly. The image runs, the machine does not | Rejected on drivers 3 and 4 |
| Kamal on a Linux machine | Yes. It deploys with no downtime | Partly. It switches traffic only to a healthy container, and a broken machine still needs a person | No | Partly | Rejected on driver 4. It is the next candidate when a deploy must have no downtime |
| k3s on one machine | No. It is an orchestrator with its own upgrades | Partly | No | Partly | Rejected on driver 2 |
| NixOS, with the app and the database in two microVMs | No. The machine needs KVM, which many VPS plans do not offer, and each guest has a fixed memory size | Yes | Yes | No. A guest inside the test VM of a CI runner is a third level of virtualization | Rejected on drivers 2 and 6. It is the next candidate when the machine runs a second app, or holds a secret that the app must not reach |
| NixOS, with the app and the database in two NixOS containers | Partly. Each container needs a private network, a firewall flow, and hardening that is not on by default | Yes | Yes | Yes | Rejected on driver 2. The containers share the kernel, so the wall adds work and protects little more than separate users on one host |
| **NixOS, every service on the host** | **Yes. Any machine that boots NixOS, with no guests** | **Yes. deploy-rs rolls back a deploy that loses SSH** | **Yes. The host is one NixOS system in `flake.nix`** | **Yes. The host boots as one VM in a NixOS test** | **Chosen. Driver 5 is met by backups off the machine, not by a wall on it** |

Every option meets driver 1, because each one runs the same Next.js output. Driver 5 depends on where the backups live, not on the option.

Sources:

- A microVM needs a hypervisor, and microvm.nix runs its guests under KVM: [microvm.nix README](https://github.com/microvm-nix/microvm.nix).
- NixOS containers share the kernel of the host and are not a security boundary: [NixOS Discourse, NixOS containers and security](https://discourse.nixos.org/t/nixos-containers-what-security-concern-are-there-when-switching-from-docker/79715).
- deploy-rs rolls back a deploy that loses the SSH connection: [deploy-rs README](https://github.com/serokell/deploy-rs).
- Kamal switches traffic with kamal-proxy after a health check: [Kamal, deploy](https://kamal-deploy.org/docs/commands/deploy/).
- nixos-anywhere installs NixOS over SSH and partitions the disk with disko: [nixos-anywhere README](https://github.com/nix-community/nixos-anywhere).
- S3 Object Lock and versioning stop a delete or an overwrite of a stored object: [Amazon S3, Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html).

## Decision

### The host

`infra/host.nix` is the host. It imports the tabkit modules `server`, `egress`, and `postgres`, which `flake.nix` pins by a tag, per [ADR-0100](0100-toolchain.md). SSH takes keys only, and the firewall opens only ports 22, 80, and 443.

| Service | Runs as | Listens on |
| --- | --- | --- |
| Caddy | Its own user | Ports 80 and 443 |
| The Next.js server | A dynamic user without privileges | `127.0.0.1:3000` |
| `app-migrate` | A dynamic user without privileges | Nothing. It runs `dbmate up` before each start of the app |
| PostgreSQL 19 | `postgres` | `127.0.0.1:5432` |
| pgBackRest | `postgres` | Nothing |

Caddy gets a certificate for the site of `infra/settings.nix`. `infra/settings.nix` holds the values of one host: its name, its disk, its address, its site, the admin keys, and the backup repository. `infra/disk.nix` holds the layout of the disk, which boots by BIOS and by UEFI.

`infra/egress.nix` sets the egress level of the host. The host fetches nothing at run time, so the level is `direct` unless the site has a proxy.

### The database roles

The setup of PostgreSQL creates two login roles for the database `app`:

| Role | Can | Used by |
| --- | --- | --- |
| `app_owner` | Own the schema, and create and change tables | `app-migrate` |
| `app` | Read and write rows, and use sequences and functions | The Next.js server |

Default privileges give `app` its rights on every table that `app_owner` creates. So a broken app can change rows, but it cannot drop a table or change the schema.

### The secrets

The host holds each secret as a file in `/var/lib/secrets`, readable by root only. systemd reads the file when the service starts, so no secret enters the Nix store.

| File | Read by | Holds |
| --- | --- | --- |
| `app.env` | The Next.js server | `DATABASE_URL` of the role `app`, `AUTH_SECRET`, `AUTH_URL`, and `SECURITY_CONTACT` |
| `migrate.env` | `app-migrate` | `DATABASE_URL` of the role `app_owner` |
| `app-password` | The setup of PostgreSQL | The password of the role `app` |
| `migrate-password` | The setup of PostgreSQL | The password of the role `app_owner` |
| `pgbackrest.env` | pgBackRest | The keys of an S3 repository |
| `heartbeat.env` | The backup ping | `HEARTBEAT_URL`, the address that the backup calls after each full backup |

The local copies live in `infra/secrets/`, which git ignores. `just host-secrets` copies them to the host. The connection to the database uses `sslmode=disable`, because it never leaves the host.

### The migrations

The unit `app-migrate` runs `dbmate up` as `app_owner` before the app starts. It runs once for each start of the app, and only one app runs. So the migrations run as an explicit step before the new app serves traffic, per [ADR-0212](0212-delivery.md).

### The deploy

`just deploy` deploys the host with deploy-rs. The host waits for a new SSH connection after the switch, and rolls back without one. A rollback returns only to a generation that deploy-rs made, so the first deploy after an install changes nothing. A deploy restarts each service whose files changed, so the app is down for its restart.

A NixOS release upgrade is `just deploy-boot`: a deploy for the next boot, then a reboot. A live switch across releases can fail.

### The backups

PostgreSQL runs on the tabkit `postgres` module. pgBackRest archives the WAL at least once a minute and takes a full backup each night.

| Part | Where |
| --- | --- |
| The repository of pgBackRest | `backup.repository` in `infra/settings.nix`. The default is a folder on the host |
| The keys of an S3 repository | `infra/secrets/pgbackrest.env` |
| The steps of a restore | `docs/guide/restore.md` |

The default folder keeps the backups on the same machine, so they do not survive the loss of the host. A host that holds real data sets an S3 bucket in another location. The bucket has versioning or Object Lock, and the key of the host cannot delete an old version. A lifecycle rule of the bucket removes old backups, so the key needs no delete right.

### What watches the host

The host runs no monitoring stack. A monitor outside the host does two things:

| Check | Alerts when |
| --- | --- |
| A call to `GET /api/health/live` on the site, every few minutes | The site does not answer `200` |
| A heartbeat that the backup calls at `HEARTBEAT_URL` after each full backup | No call arrives for more than 26 hours |

Each alert names its runbook in `docs/guide/runbooks/`.

### What protects the data

| Threat | Protection |
| --- | --- |
| A broken app changes or deletes rows | The backups restore the data to any minute. The app cannot reach the backups |
| A broken app drops a table or changes the schema | The role `app` has no right to do it |
| A broken app reads the files of PostgreSQL | The app runs as a dynamic user, and only `postgres` reads the data folder |
| A broken app with a kernel exploit takes the host | The backups are off the machine, and the key of the host cannot delete them |
| The machine is lost | The backups are off the machine. A new host restores them |

### The local tiers

| Tier | Recipe | Runs |
| --- | --- | --- |
| Inner loop | `just db-up`, then `just dev` | The same as on a provider, per [ADR-0212](0212-delivery.md) |
| Full tier | `just full-tier` | The host as one VM in a NixOS test, with local secrets and an empty database. A client checks that the app serves and that the migrations ran. The host takes a backup and restores it |

The full tier is a check in `flake.nix`, so `just ci` runs it. It needs KVM, which a GitHub runner and a Linux laptop both have.

## Consequences

The project runs the machine: the disk, the backup bucket, the outside monitor, and the NixOS release. A provider did this before.

The app and PostgreSQL share one kernel. An attacker with a kernel exploit who takes the app takes the host, and the backups are the only part out of reach.

A deploy of the app restarts the app, so each deploy has a short downtime.

The `disko` input is in `flake.nix` in both modes. A project on a provider never fetches it.

## Rules

- A project has the self-hosted mode only when it has the `infra/` folder. `flake.nix` loads `infra/flake-module.nix` only when it exists.
- Every service runs on the host. The host imports the tabkit modules `server`, `egress`, and `postgres`, and no guest or container.
- PostgreSQL listens only on the loopback address.
- The migrations run as `app_owner`. The app runs as `app`, which has no right to change the schema.
- A secret is a file in `/var/lib/secrets` on the host, never in git or in the Nix store.
- pgBackRest archives the WAL and takes a nightly full backup. A host that holds real data keeps the repository in a bucket in another location.
- The key of the host cannot delete or overwrite a backup in the bucket.
- The migrations run in `app-migrate` before the app starts, never in the app.
- A deploy runs through deploy-rs with magic rollback. `(CI: ci)`
- The first deploy after `just host-install` changes nothing, so that a rollback has a generation to return to.
- A NixOS release upgrade is `just deploy-boot`, never a live switch.
- The full tier is a check of `just ci`. `(CI: ci)`
- A monitor outside the host checks the site and the backup heartbeat, and each of its alerts names a runbook in `docs/guide/runbooks/`.
