# The full tier of the self-hosted mode, per ADR-0211. The host runs as one VM with local secrets and an empty
# database. A client beyond the host checks that the app migrated the database and serves. The host also takes a
# backup and restores it into a scratch folder.
{ pkgs, modules }:
let
  keys = import "${pkgs.path}/nixos/tests/ssh-keys.nix" pkgs;
  appPassword = "local-full-tier-app";
  ownerPassword = "local-full-tier-owner";
  appEnv = pkgs.writeText "app.env" ''
    DATABASE_URL=postgres://app:${appPassword}@127.0.0.1:5432/app?sslmode=disable
    AUTH_SECRET=local-full-tier-secret-with-at-least-32-characters
    AUTH_URL=http://host
    SECURITY_CONTACT=mailto:security@example.com
  '';
  migrateEnv = pkgs.writeText "migrate.env" ''
    DATABASE_URL=postgres://app_owner:${ownerPassword}@127.0.0.1:5432/app?sslmode=disable
  '';
in
pkgs.testers.runNixOSTest {
  name = "full-tier";

  nodes = {
    host =
      { lib, ... }:
      {
        imports = modules;
        virtualisation = {
          cores = 2;
          memorySize = 2048;
          diskSize = 4096;
        };
        # The client finds the host by the name of its node.
        networking.hostName = lib.mkForce "host";
        tabkit.server.adminKeys = lib.mkForce [ keys.snakeOilEd25519PublicKey ];
        # The local secrets reach the host at run time, as on a deployed host.
        systemd.tmpfiles.rules = [
          "d /var/lib/secrets 0700 root root -"
          "C /var/lib/secrets/app.env 0400 root root - ${appEnv}"
          "C /var/lib/secrets/migrate.env 0400 root root - ${migrateEnv}"
          "f /var/lib/secrets/app-password 0400 root root - ${appPassword}"
          "f /var/lib/secrets/migrate-password 0400 root root - ${ownerPassword}"
        ];
      };
    client.environment.systemPackages = [ pkgs.curl ];
  };

  testScript = ''
    psql = "runuser -u postgres -- psql -d app -tAc"
    start_all()

    with subtest("The app serves from beyond the host"):
        try:
            client.wait_until_succeeds("curl -sf http://host/api/health/live", timeout=300)
        except Exception:
            host.execute("systemctl --no-pager status app-migrate app caddy postgresql-passwords >&2; journalctl --no-pager -n 80 -u app-migrate -u app -u caddy >&2")
            raise
        client.succeed("curl -sf -o /dev/null http://host/register")

    query = "SELECT count(*) FROM schema_migrations"
    expected = "${toString (builtins.length (builtins.attrNames (builtins.readDir ../../db/migrations)))}"

    with subtest("The schema owner migrated the empty database"):
        count = host.succeed(f"{psql} '{query}'").strip()
        assert count == expected, count

    with subtest("The app role reads rows but cannot change the schema"):
        url = "postgres://app:${appPassword}@127.0.0.1:5432/app?sslmode=disable"
        host.succeed(f"runuser -u postgres -- psql '{url}' -tAc '{query}'")
        host.fail(f"runuser -u postgres -- psql '{url}' -c 'DROP TABLE schema_migrations'")
        host.fail(f"runuser -u postgres -- psql '{url}' -c 'CREATE TABLE intruder (id int)'")

    with subtest("PostgreSQL is closed beyond the host"):
        client.fail("curl -s --max-time 5 telnet://host:5432")

    with subtest("A full backup runs and calls the heartbeat"):
        host.succeed("systemctl start tabkit-postgres-backup.service")
        host.succeed("runuser -u postgres -- pgbackrest --stanza=main info | grep -q 'full backup'")
        host.wait_until_succeeds("systemctl show -p Result backup-heartbeat.service | grep -qx Result=success", timeout=60)

    with subtest("The backup restores into a scratch folder with every migration"):
        scratch = "/var/lib/postgresql/restore-test"
        pg = "runuser -u postgres --"
        host.succeed(f"{pg} mkdir -m 0700 {scratch}")
        host.succeed(f"{pg} pgbackrest --stanza=main --pg1-path={scratch} --archive-mode=off restore")
        host.succeed(f"{pg} touch {scratch}/postgresql.conf")
        host.succeed(f"{pg} pg_ctl -D {scratch} -l /tmp/restore-test.log -w -o '-p 5433 -c listen_addresses=localhost -c unix_socket_directories=/tmp -c archive_mode=off' start")
        host.wait_until_succeeds(f"{pg} psql -h /tmp -p 5433 -d app -tAc 'select pg_is_in_recovery()' | grep -qx f", timeout=120)
        restored = host.succeed(f"{pg} psql -h /tmp -p 5433 -d app -tAc '{query}'").strip()
        assert restored == expected, restored
        host.succeed(f"{pg} pg_ctl -D {scratch} -m fast stop")
  '';
}
