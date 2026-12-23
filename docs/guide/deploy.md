# Deploy the app

A provider runs the image of `flake.nix`, per [ADR-0212](../adr/0212-delivery.md). An operator runs each deploy. No workflow deploys.

A project with `infra/` runs on its own host instead. It follows [Deploy your own host](#deploy-your-own-host).

## Before the first deploy

1. Create the database `app` at the provider. Note its URL with `sslmode=verify-full`.
2. Give the provider the CA certificate of the database, if the URL names one with `sslrootcert`.
3. As the admin user of the provider, create the two roles of [ADR-0300](../adr/0300-data.md) with the SQL below.
4. Set the runtime variables at the provider: `DATABASE_URL` of the role `app`, `AUTH_SECRET`, `AUTH_URL`, and `SECURITY_CONTACT`.
5. Run `just auth-secret` to make a value for `AUTH_SECRET`.

```sql
CREATE ROLE app_owner LOGIN PASSWORD '<owner-password>';
CREATE ROLE app LOGIN PASSWORD '<app-password>';
ALTER DATABASE app OWNER TO app_owner;
\c app
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO app_owner;
GRANT USAGE ON SCHEMA public TO app;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO app;
```

## Deploy a change

1. Run `just ci`, which runs the full tier. Deploy only a commit that passes.
2. Build the image: `nix build .#image`. It writes the image archive to `result`.
3. Push the archive to the registry of the provider, with the provider's own command.
4. Apply the migrations: run `just db-migrate` with the `DATABASE_URL` of the schema owner `app_owner`, per [ADR-0300](../adr/0300-data.md).
5. Give the app the `DATABASE_URL` of the role `app`.
6. Start the new image at the provider.
7. Check that `GET /api/health/live` answers `200`.

The migrations run before the new image serves traffic. The old image runs against the new schema for a short time, so a migration keeps the old code working.

## Run the image locally first

Run `just full-tier`. It runs the same image in a VM with the two database roles. This is the full tier of `local`, per [ADR-0212](../adr/0212-delivery.md).

## Roll back

1. Start the previous image at the provider.
2. Keep the schema. A rollback of the image does not undo a migration.

## Deploy your own host

A project with `infra/` runs on one NixOS machine, per [ADR-0211](../adr/0211-self-hosted-mode.md).

### Before the first install

1. Set each value of `infra/settings.nix`: the host name, the disk, the address, the site, your SSH key, and the backup repository.
2. Make the folder `infra/secrets/`. Git ignores it.
3. Write `infra/secrets/app-password` and `infra/secrets/migrate-password`, each with a new random password.
4. Write `infra/secrets/app.env` with `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `SECURITY_CONTACT`, the `SMTP_` values, and `TRUSTED_PROXY_RANGES`, as `.env.example` lists them.
5. Point `DATABASE_URL` of `app.env` at `postgres://app:<app-password>@127.0.0.1:5432/app?sslmode=disable`.
6. Write `infra/secrets/migrate.env` with one line: `DATABASE_URL=postgres://app_owner:<migrate-password>@127.0.0.1:5432/app?sslmode=disable`.
7. Run `just auth-secret` to make a value for `AUTH_SECRET`.
8. For an S3 backup repository, write `infra/secrets/pgbackrest.env` with `PGBACKREST_REPO1_S3_KEY`, `PGBACKREST_REPO1_S3_KEY_SECRET`, and `PGBACKREST_REPO1_CIPHER_PASS`.
9. Give the S3 key no right to delete an old version, and turn on versioning or Object Lock in the bucket.
10. Set up the outside monitor, as the section below shows. Write its heartbeat address to `infra/secrets/heartbeat.env` as `HEARTBEAT_URL`.
11. Run `just full-tier`. It boots the host as one VM and checks the app.

### Install the host

1. Boot the machine into a rescue system that accepts your SSH key as root.
2. Run `just host-install`. It erases the disk of `infra/settings.nix` and installs the host.
3. Run `just host-secrets`. It copies `infra/secrets/` to the host.
4. Reboot the host: `ssh root@<address> systemctl reboot`.
5. Run `just deploy` once. It changes nothing, but a later rollback needs a generation that deploy-rs made.
6. Point the DNS name of the site at the address of the host.
7. Check that `GET /api/health/live` answers `200` on the site.

### Deploy a change to the host

1. Run `just ci`, which runs the full tier. Deploy only a commit that passes it.
2. Run `just deploy`. The migrations run before the new app starts.
3. Check that `GET /api/health/live` answers `200`.

A deploy that loses SSH rolls back by itself after five minutes.

### Upgrade the NixOS release

1. Move the `nixos` input to the new release, then run `just ci`.
2. Run `just deploy-boot`. It deploys for the next boot, then reboots the host.

### Roll back the host

Run `ssh root@<address> nixos-rebuild switch --rollback --no-reexec`. The flag skips a rebuild of `nixos-rebuild` itself, which needs a `nixos-config` path that a flake host does not have. The schema stays, so a rollback does not undo a migration.

### Set up the outside monitor

The host runs no monitoring. An uptime service outside the host watches it, per [ADR-0211](../adr/0211-self-hosted-mode.md).

1. Add an HTTP check of `https://<site>/api/health/live` every five minutes. It alerts when the answer is not `200`.
2. Add a heartbeat check with a period of 24 hours and a grace of 2 hours.
3. Write the address of the heartbeat to `infra/secrets/heartbeat.env` as `HEARTBEAT_URL`.
4. Link each alert to its runbook in [the runbooks](runbooks/README.md).

The backups and the restore steps are in [the restore guide](restore.md).

### Change a secret

1. Change the file in `infra/secrets/`.
2. Run `just host-secrets`.
3. Restart the services that read it: `ssh root@<address> systemctl restart postgresql-passwords app`.
4. Check that `GET /api/health/live` answers `200`.

A new `app-password` also needs the same password in `DATABASE_URL` of `app.env`. A new `migrate-password` also needs it in `migrate.env`. Change both files together.
