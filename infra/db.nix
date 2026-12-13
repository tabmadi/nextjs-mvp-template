# The database of the host, per ADR-0211: PostgreSQL on the loopback address with two roles, and pgBackRest, which
# archives the WAL and takes a nightly full backup.
{
  settings,
  postgresql,
  pkgs,
  lib,
  ...
}:
let
  s3Backup = (settings.backup.repository.repo1-type or "posix") == "s3";
in
{
  tabkit.postgres = {
    enable = true;
    package = postgresql;
    address = "127.0.0.1";
    # The schema owner runs the migrations, and the default privileges give the app only its rows.
    setup = ''
      SELECT 'CREATE ROLE app_owner LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_owner')\gexec
      SELECT 'CREATE ROLE app LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app')\gexec
      SELECT 'CREATE DATABASE app OWNER app_owner' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'app')\gexec
      \c app
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      ALTER SCHEMA public OWNER TO app_owner;
      GRANT USAGE ON SCHEMA public TO app;
      ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app;
      ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app;
      ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO app;
    '';
    backup = {
      enable = true;
      inherit (settings.backup) repository;
      environmentFile = if s3Backup then "/var/lib/secrets/pgbackrest.env" else null;
    };
  };

  # Only root reads the secrets folder, so an operator runs pgBackRest and pg_ctl as postgres through this command.
  environment.systemPackages = [
    (pkgs.writeShellScriptBin "pgbackrest-env" ''
      if [ -r /var/lib/secrets/pgbackrest.env ]; then
        set -a
        . /var/lib/secrets/pgbackrest.env
        set +a
      fi
      exec ${pkgs.util-linux}/bin/runuser -u postgres -- "$@"
    '')
  ];

  # The passwords come from the secrets folder at each start, so they never enter the Nix store.
  systemd.services.postgresql-passwords = {
    description = "Set the passwords of the database roles";
    after = [ "tabkit-postgres-setup.service" ];
    requires = [ "tabkit-postgres-setup.service" ];
    wantedBy = [ "multi-user.target" ];
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
    };
    script = ''
      app=$(cat /var/lib/secrets/app-password)
      owner=$(cat /var/lib/secrets/migrate-password)
      ${pkgs.util-linux}/bin/runuser -u postgres -- ${postgresql}/bin/psql --quiet --set=app="$app" --set=owner="$owner" <<'SQL'
      ALTER ROLE app WITH PASSWORD :'app';
      ALTER ROLE app_owner WITH PASSWORD :'owner';
      SQL
    '';
  };

  # The outside monitor alerts when this call stops, per ADR-0211.
  systemd.services.tabkit-postgres-backup.onSuccess = [ "backup-heartbeat.service" ];
  systemd.services.backup-heartbeat = {
    description = "Report a full backup to the outside monitor";
    serviceConfig = {
      Type = "oneshot";
      EnvironmentFile = "-/var/lib/secrets/heartbeat.env";
      DynamicUser = true;
    };
    script = ''
      if [ -n "''${HEARTBEAT_URL:-}" ]; then
        ${lib.getExe pkgs.curl} -fsS -m 30 --retry 5 "$HEARTBEAT_URL"
      fi
    '';
  };
}
