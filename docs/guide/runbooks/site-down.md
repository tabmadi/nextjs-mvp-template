# The site is down

`GET /api/health/live` on the site does not answer `200`. The host, Caddy, or the app has stopped.

## What to do

1. Run `ssh root@<address> systemctl --failed`.
2. Run `systemctl status caddy app app-migrate postgresql`.
3. Read the log of the failed unit: `journalctl -u <unit> -n 100`.
4. If the disk is full, follow [the disk runbook](disk-full.md).
5. Restart the failed unit: `systemctl restart <unit>`.
6. Check that the monitor shows the site up within 5 minutes.

## Escalate

If the host does not answer SSH, use the console of the provider and reboot the machine.

If a deploy caused it and the host did not roll back, roll back as [the deploy guide](../deploy.md) shows.
