# The closed network, per ADR-0200. At the `internal` and `airgap` levels, the host and its guests open a connection
# only to the ranges of `settings.closed`. A reply, such as SSH or a published port, always passes.
{
  config,
  lib,
  settings,
  ...
}:
let
  closed = lib.elem config.tabkit.egress.level [
    "internal"
    "airgap"
  ];
  inherit (settings.closed) ranges dns;
  inherit (config.tabkit.microvmHost) uplink;
  allowed = lib.optionalString (
    ranges != [ ]
  ) "ip daddr { ${lib.concatStringsSep ", " ranges} } accept";
in
{
  config = lib.mkIf closed {
    networking.nameservers = lib.mkForce dns;
    networking.timeServers = lib.mkForce [ ];
    tabkit.microvmHost.nameservers = lib.mkForce dns;
    # The guests take their time from the host, also with no time server.
    services.chrony.extraConfig = lib.mkAfter "local stratum 10";

    # Both chains run beside the rules of the microVM host, and a drop here is final.
    networking.nftables.tables.closed = {
      family = "inet";
      content = ''
        chain forward {
          type filter hook forward priority -1; policy accept;
          oifname != "${uplink}" accept
          ct state established,related accept
          ${allowed}
          counter drop
        }
        chain output {
          type filter hook output priority -1; policy accept;
          oifname != "${uplink}" accept
          ct state established,related accept
          icmpv6 type { nd-neighbor-solicit, nd-neighbor-advert, nd-router-solicit } accept
          udp sport 68 udp dport 67 accept
          ${allowed}
          counter reject
        }
      '';
    };
  };
}
