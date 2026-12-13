# The host of the self-hosted mode, per ADR-0211. Every service runs on the host, with no guest.
{
  settings,
  modulesPath,
  ...
}:
{
  imports = [
    "${modulesPath}/installer/scan/not-detected.nix"
    ./app.nix
    ./db.nix
  ];

  system.stateVersion = "26.05";

  # The drivers of the disks and the network of most servers and of a QEMU copy.
  boot.initrd.availableKernelModules = [
    "ahci"
    "nvme"
    "sd_mod"
    "xhci_pci"
    "virtio_pci"
    "virtio_blk"
    "virtio_scsi"
  ];
  networking.hostName = settings.hostName;

  # The first network interface is eth0, so the uplink has the same name on every machine.
  networking.usePredictableInterfaceNames = false;
  networking.useNetworkd = true;
  systemd.network.networks."10-uplink" = {
    matchConfig.Name = "eth0";
    networkConfig.DHCP = "yes";
    linkConfig.RequiredForOnline = "routable";
  };

  tabkit.server = {
    enable = true;
    inherit (settings) adminKeys;
  };

  # The host has no swap partition, so compressed memory takes the peaks of a small VPS.
  zramSwap.enable = true;
}
