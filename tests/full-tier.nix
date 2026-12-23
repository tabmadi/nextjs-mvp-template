# The full tier on a provider, per ADR-0212. A VM runs PostgreSQL with the two roles of ADR-0300, applies the
# migrations as the schema owner, and runs the production image in Podman as the app role. A client checks that it serves.
{
  pkgs,
  image,
  migrations,
}:
let
  appUrl = "postgres://app:local-full-tier-app@127.0.0.1:5432/app?sslmode=disable";
  ownerUrl = "postgres://app_owner:local-full-tier-owner@127.0.0.1:5432/app?sslmode=disable";
in
pkgs.testers.runNixOSTest {
  name = "full-tier";

  nodes = {
    server = {
      virtualisation = {
        cores = 2;
        memorySize = 2048;
        diskSize = 4096;
      };
      services.postgresql = {
        enable = true;
        package = pkgs.postgresql_19;
        authentication = "host all all 127.0.0.1/32 scram-sha-256";
        initialScript = pkgs.writeText "roles.sql" ''
          CREATE ROLE app_owner LOGIN PASSWORD 'local-full-tier-owner';
          CREATE ROLE app LOGIN PASSWORD 'local-full-tier-app';
          CREATE DATABASE app OWNER app_owner;
          \c app
          REVOKE CREATE ON SCHEMA public FROM PUBLIC;
          ALTER SCHEMA public OWNER TO app_owner;
          GRANT USAGE ON SCHEMA public TO app;
          ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app;
          ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app;
          ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO app;
        '';
      };
      virtualisation.podman.enable = true;
      environment.systemPackages = [ pkgs.dbmate ];
      networking.firewall.allowedTCPPorts = [ 3000 ];
    };
    client.environment.systemPackages = [ pkgs.curl ];
  };

  testScript = ''
    start_all()
    # The initial script creates the roles and the database in postgresql-setup, after postgresql is up.
    server.wait_for_unit("postgresql-setup.service")

    with subtest("The schema owner applies the migrations"):
        server.succeed("DBMATE_NO_DUMP_SCHEMA=true DATABASE_URL='${ownerUrl}' dbmate --migrations-dir ${migrations} --wait migrate")

    with subtest("The image serves as the app role from beyond the server"):
        server.succeed("podman load < ${image}")
        server.succeed(
            "podman run -d --name app --network host "
            "-e DATABASE_URL='${appUrl}' "
            "-e AUTH_SECRET=local-full-tier-secret-with-at-least-32-characters "
            "-e AUTH_URL=http://server:3000 "
            "-e SECURITY_CONTACT=mailto:security@example.com "
            "app:latest"
        )
        try:
            client.wait_until_succeeds("curl -sf http://server:3000/api/health/live", timeout=180)
        except Exception:
            server.execute("podman logs app >&2")
            raise
        client.succeed("curl -sf -o /dev/null http://server:3000/register")
  '';
}
