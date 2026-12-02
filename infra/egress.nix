# The egress of the host, per the egress ADR of tabkit. The guests fetch nothing: their closures come from the store of the host.
# Follow docs/egress.md to choose the level and the mirrors for a site.
{
  tabkit.egress = {
    enable = true;
    # One of direct, proxy, internal, or airgap. The last two also close the network, per ADR-0211.
    level = "direct";
    # The proxy URL at the proxy level, without credentials. A URL with credentials goes into `environmentFile`.
    proxy = null;
    # The names and ranges of the site that each machine reaches directly.
    noProxy = [ ];
    # The internal Nix caches and their keys. At internal and airgap, they are the only substituters.
    substituters = [ ];
    trustedPublicKeys = [ ];
    # The registry that mirrors each upstream under a path of its host name.
    registryMirror = null;
  };
}
