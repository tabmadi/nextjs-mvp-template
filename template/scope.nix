# The template scope, per TPL-0000. The template module of tabkit adds the lint-scope check and the templates output.
# The hosting modes of TPL-0001 are two outputs: `default` for a provider, and `self-hosted`, which keeps infra/.
{ inputs, ... }:
{
  imports = [ inputs.tabkit.flakeModules.template ];

  # The template keeps infra/, so the root flake runs only the full tier of the self-hosted mode. This check runs
  # the full tier of the provider mode, which every copy without infra/ runs as `full-tier`.
  perSystem =
    { config, pkgs, ... }:
    {
      checks = pkgs.lib.optionalAttrs pkgs.stdenv.isx86_64 {
        full-tier-provider = import ../tests/full-tier.nix {
          inherit pkgs;
          inherit (config.packages) image;
          migrations = ../db/migrations;
        };
      };
    };

  tabkit.template = {
    extraVoice = [
      "github\\.com/tabmadi"
      "blueprints"
    ];
    description = "A Next.js modular monolith for one product, one deployable, and one team";
    welcomeText = ''
      # A new project

      1. Pin the template version of this copy: `just template-pin ${inputs.self.rev or "master"}`
      2. Follow `Starting a project` in `README.md`.
    '';
    exclude = [ "infra" ];
    variants.self-hosted.welcomeText = ''
      # A new self-hosted project

      1. Pin the template version of this copy: `just template-pin ${inputs.self.rev or "master"}`
      2. Follow `Starting a project` in `README.md`.
    '';
  };
}
