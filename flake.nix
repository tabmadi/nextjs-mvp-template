# The toolchain, the git hooks, the app, its image, and the checks, per ADR-0100, ADR-0110, ADR-0211, and ADR-0212.
# The tabkit module holds every shared part, and this file adds the parts of the app.
{
  description = "A Next.js modular monolith for one product, one deployable, and one team";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    # The machines of the self-hosted mode build from the stable release, per ADR-0100.
    nixos.url = "github:NixOS/nixpkgs/nixos-26.05";
    flake-parts = {
      url = "github:hercules-ci/flake-parts";
      inputs.nixpkgs-lib.follows = "nixpkgs";
    };
    # A new version is a new tag here.
    tabkit = {
      url = "github:tabmadi/tabkit/v0.61.0";
      inputs.nixpkgs.follows = "nixpkgs";
      inputs.flake-parts.follows = "flake-parts";
      inputs.nixos-stable.follows = "nixos";
    };
    # The template that this repo came from, per ADR-0102. It is not a flake, and flake.lock pins its commit.
    template = {
      url = "github:tabmadi/nextjs-mvp-template";
      flake = false;
    };
    # The disk layout of the self-hosted mode, per ADR-0211. A project on a provider never fetches it.
    disko = {
      url = "github:nix-community/disko";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    inputs@{ flake-parts, tabkit, ... }:
    flake-parts.lib.mkFlake { inherit inputs; } {
      # The template scope adds its own checks and outputs. A copy has no template/ folder, so it adds nothing.
      # The bun module of tabkit holds Bun, bun2nix, the hook for bun.nix, and the install and check helpers.
      imports = [
        tabkit.flakeModules.default
        tabkit.flakeModules.bun
      ]
      ++ inputs.nixpkgs.lib.optional (builtins.pathExists ./template/scope.nix) ./template/scope.nix
      # The self-hosted mode of ADR-0211 adds the host, its deploy, and its full tier. A project on a provider has no infra/.
      ++ inputs.nixpkgs.lib.optional (builtins.pathExists ./infra/flake-module.nix) ./infra/flake-module.nix;

      perSystem =
        {
          pkgs,
          config,
          system,
          ...
        }:
        let
          inherit (config.tabkit.bun) install check;
          # Node.js runs the app in production, per ADR-0110.
          nodejs = pkgs.nodejs_26;
          # Biome finds its config in .config/ only through this flag, per ADR-0110.
          biomeConfig = "--config-path .config";

          # The standalone output of Next.js, with the static files and the migrations.
          app = pkgs.stdenv.mkDerivation (
            install
            // {
              pname = "app";
              # The app cuts no release, so the commit names the build, per ADR-0112.
              version = inputs.self.shortRev or inputs.self.dirtyShortRev or "dev";
              # The Next.js deploymentId, so a tab from an older build reloads, per ADR-0303.
              BUILD_VERSION = inputs.self.rev or inputs.self.dirtyRev or "dev";
              buildPhase = ''
                runHook preBuild
                node node_modules/next/dist/bin/next build
                mkdir -p public
                cp node_modules/rapidoc/dist/rapidoc-min.js public/
                runHook postBuild
              '';
              installPhase = ''
                runHook preInstall
                mkdir -p $out/share
                cp -r .next/standalone $out/share/app
                cp -r .next/static $out/share/app/.next/static
                cp -r public $out/share/app/public
                cp -r db/migrations $out/share/migrations
                runHook postInstall
              '';
              # The standalone output holds prebuilt native modules, such as @node-rs/argon2.
              nativeBuildInputs = install.nativeBuildInputs ++ [ pkgs.autoPatchelfHook ];
              buildInputs = [ pkgs.stdenv.cc.cc.lib ];
              autoPatchelfIgnoreMissingDeps = [ "libc.musl-x86_64.so.1" ];
              dontStrip = true;
            }
          );

          # The image that every provider runs, per ADR-0212. It runs as a user without privileges.
          image = pkgs.dockerTools.buildLayeredImage {
            name = "app";
            tag = "latest";
            contents = [ pkgs.dockerTools.caCertificates ];
            extraCommands = "mkdir -m 1777 tmp";
            config = {
              Cmd = [
                "${nodejs}/bin/node"
                "${app}/share/app/server.js"
              ];
              WorkingDir = "${app}/share/app";
              User = "1000:1000";
              Env = [
                "NODE_ENV=production"
                "NEXT_TELEMETRY_DISABLED=1"
                "HOSTNAME=0.0.0.0"
                "PORT=3000"
              ];
              ExposedPorts."3000/tcp" = { };
              Healthcheck = {
                Test = [
                  "CMD"
                  "${nodejs}/bin/node"
                  "--eval"
                  "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
                ];
                Interval = 30000000000;
                Timeout = 3000000000;
                StartPeriod = 20000000000;
                Retries = 3;
              };
            };
          };
        in
        {
          tabkit.packages = [
            # A local RapiDoc page for an OpenAPI document, per ADR-0303.
            inputs.tabkit.packages.${system}.tabkit-api-docs
            nodejs
            pkgs.biome
            pkgs.dbmate
            # The package includes tsgolint, which the type-aware rules need, per ADR-0110.
            pkgs.oxlint
            # pg_dump for the rollback test, per ADR-0300.
            pkgs.postgresql_19
          ];

          # Next.js needs Node.js and the hoisted layout of a plain `bun install`.
          tabkit.bun = {
            tools = [ nodejs ];
            installFlags = [ "--linker=hoisted" ];
            env.NEXT_TELEMETRY_DISABLED = "1";
          };

          # dbmate writes no schema dump. The migrations are the authority, per ADR-0300.
          tabkit.env.DBMATE_NO_DUMP_SCHEMA = "true";

          # A fix stops the commit, so the engineer reviews the change and stages it.
          tabkit.hooks.biome = {
            name = "biome";
            entry = "${pkgs.biome}/bin/biome check ${biomeConfig} --write --no-errors-on-unmatched";
            files = "\\.(ts|tsx|js|jsx|css)$";
          };

          packages = {
            default = app;
            inherit image;
          };

          checks = {
            build = app;
            inherit image;
            lint-ts = check "lint-ts" [ pkgs.biome pkgs.oxlint pkgs.just ] ''
              node node_modules/next/dist/bin/next typegen
              biome ci ${biomeConfig} --error-on-warnings .
              node node_modules/typescript/bin/tsc --noEmit
              IN_NIX_SHELL=1 just lint-types
            '';
            test =
              check "test" [ ]
                "NODE_OPTIONS=--conditions=react-server node node_modules/vitest/vitest.mjs run --config .config/vitest.config.ts --project unit --coverage";
            # The database tests run against a PostgreSQL that lives only inside the check.
            test-integration =
              check "test-integration"
                [
                  pkgs.dbmate
                  pkgs.postgresql_19
                ]
                ''
                  export PGDATA=$TMPDIR/pgdata
                  initdb --username=app --auth=trust --no-instructions >/dev/null
                  pg_ctl --wait --log=$TMPDIR/pg.log \
                    --options="-c listen_addresses=127.0.0.1 -c port=5433 -c unix_socket_directories=$TMPDIR" start
                  createdb --host=127.0.0.1 --port=5433 --username=app app_test
                  export TEST_DATABASE_URL=postgres://app@127.0.0.1:5433/app_test?sslmode=disable
                  # The environment schema of ADR-0212 needs the auth values, so the check sets values for tests only.
                  export AUTH_SECRET=check-only-secret-with-at-least-32-characters AUTH_URL=http://localhost:3000
                  export SECURITY_CONTACT=mailto:security@example.com
                  export DBMATE_NO_DUMP_SCHEMA=true
                  dbmate --env TEST_DATABASE_URL up
                  NODE_OPTIONS=--conditions=react-server node node_modules/vitest/vitest.mjs run --config .config/vitest.config.ts --project database
                  pg_ctl --wait stop
                '';
          }
          # The provider mode runs the image in a VM. The self-hosted mode has its own full tier, per ADR-0211.
          // pkgs.lib.optionalAttrs (!builtins.pathExists ./infra) {
            full-tier = import ./tests/full-tier.nix {
              inherit pkgs image;
              migrations = ./db/migrations;
            };
          };
        };
    };
}
