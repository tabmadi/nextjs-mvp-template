# The app of the host, per ADR-0211: Caddy in front of the Next.js server, and the migrations before each start.
{
  app,
  nodejs,
  settings,
  pkgs,
  ...
}:
let
  # The migrations and the app read different files, so the app never holds the password of the schema owner.
  database = [
    "postgresql.service"
    "postgresql-passwords.service"
  ];
in
{
  systemd.services.app-migrate = {
    description = "Apply the pending migrations";
    before = [ "app.service" ];
    requiredBy = [ "app.service" ];
    after = database;
    requires = database;
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
      EnvironmentFile = "/var/lib/secrets/migrate.env";
      DynamicUser = true;
      Restart = "on-failure";
      RestartSec = 5;
    };
    environment.DBMATE_NO_DUMP_SCHEMA = "true";
    script = "${pkgs.dbmate}/bin/dbmate --migrations-dir ${app}/share/migrations --wait up";
  };

  systemd.services.app = {
    description = "The Next.js server";
    wantedBy = [ "multi-user.target" ];
    environment = {
      NODE_ENV = "production";
      NEXT_TELEMETRY_DISABLED = "1";
      HOSTNAME = "127.0.0.1";
      PORT = "3000";
    };
    serviceConfig = {
      ExecStart = "${nodejs}/bin/node ${app}/share/app/server.js";
      WorkingDirectory = "${app}/share/app";
      EnvironmentFile = "/var/lib/secrets/app.env";
      DynamicUser = true;
      Restart = "always";
    };
  };

  services.caddy = {
    enable = true;
    virtualHosts.${settings.site}.extraConfig = "reverse_proxy 127.0.0.1:3000";
  };
  networking.firewall.allowedTCPPorts = [
    80
    443
  ];
}
