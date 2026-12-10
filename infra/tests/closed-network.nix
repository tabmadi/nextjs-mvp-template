# The test of the closed network, per ADR-0211. A guest behind the host and the host itself reach only a listed range.
# An open host with the same network proves that the rules of infra/closed.nix make the difference.
{ inputs }:
{ lib, pkgs, ... }:
let
  outsideAddress = "198.51.100.50";
  siteAddress = "198.51.100.129";
  address = value: [
    {
      address = value;
      prefixLength = 24;
    }
  ];
  echo = {
    wantedBy = [ "multi-user.target" ];
    after = [ "network.target" ];
    serviceConfig.ExecStart = "${pkgs.socat}/bin/socat TCP-LISTEN:8443,fork,reuseaddr SYSTEM:'echo reached'";
  };
  host = level: uplinkAddress: vlan: gateway: {
    imports = [
      inputs.tabkit.nixosModules.egress
      inputs.tabkit.nixosModules.microvm-host
      ../closed.nix
    ];
    _module.args.settings.closed = {
      ranges = [ "198.51.100.128/25" ];
      dns = [ siteAddress ];
    };
    virtualisation.vlans = [
      1
      vlan
    ];
    networking = {
      useDHCP = false;
      nftables.enable = true;
      firewall.allowedTCPPorts = [ 22 ];
      interfaces.eth1.ipv4.addresses = lib.mkForce (address uplinkAddress);
      interfaces.eth2.ipv4.addresses = lib.mkForce (address gateway);
      nat = {
        enable = true;
        externalInterface = "eth1";
        internalInterfaces = [ "eth2" ];
      };
    };
    services.chrony.enable = true;
    services.openssh.enable = true;
    environment.systemPackages = [ pkgs.socat ];
    tabkit.egress = {
      enable = true;
      inherit level;
    };
    tabkit.microvmHost.uplink = "eth1";
  };
  guest = vlan: own: gateway: {
    virtualisation.vlans = [ vlan ];
    networking = {
      useDHCP = false;
      interfaces.eth1.ipv4 = {
        addresses = lib.mkForce (address own);
        routes = [
          {
            address = "198.51.100.0";
            prefixLength = 24;
            via = gateway;
          }
        ];
      };
    };
    environment.systemPackages = [ pkgs.socat ];
  };
in
{
  name = "closed-network";

  nodes = {
    closed = host "airgap" "198.51.100.2" 2 "10.20.1.1";
    open = host "direct" "198.51.100.3" 3 "10.20.2.1";
    closedguest = guest 2 "10.20.1.10" "10.20.1.1";
    openguest = guest 3 "10.20.2.10" "10.20.2.1";
    outside = {
      virtualisation.vlans = [ 1 ];
      networking.firewall.enable = false;
      networking.interfaces.eth1.ipv4.addresses = lib.mkForce (
        address outsideAddress ++ address siteAddress
      );
      environment.systemPackages = [ pkgs.socat ];
      systemd.services.echo = echo;
    };
  };

  testScript = ''
    start_all()
    for machine in [closed, open, closedguest, openguest]:
        machine.wait_for_unit("multi-user.target")
    outside.wait_for_unit("echo.service")

    read = "socat -T 5 - TCP:{}:8443,connect-timeout=5 </dev/null | grep reached"

    with subtest("An open host and its guest reach the outside"):
        open.wait_until_succeeds(read.format("${outsideAddress}"), timeout=60)
        openguest.wait_until_succeeds(read.format("${outsideAddress}"), timeout=60)

    with subtest("A closed host and its guest reach only the listed range"):
        closed.wait_until_succeeds(read.format("${siteAddress}"), timeout=60)
        closedguest.wait_until_succeeds(read.format("${siteAddress}"), timeout=60)
        closed.fail(read.format("${outsideAddress}"))
        closedguest.fail(read.format("${outsideAddress}"))

    with subtest("SSH still reaches a closed host"):
        # sshd makes its host keys on first boot, which takes a while on a slow runner.
        closed.wait_for_unit("sshd.service")
        outside.wait_until_succeeds(
            "socat -T 5 - TCP:198.51.100.2:22,connect-timeout=5 </dev/null | grep SSH-2.0", timeout=120
        )
  '';
}
