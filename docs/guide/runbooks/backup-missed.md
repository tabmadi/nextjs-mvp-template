# A backup heartbeat is missing

No full backup reported to the monitor for more than 26 hours. WAL archives still allow a restore, but it takes longer.

## What to do

1. Run `ssh root@<address>`.
2. Read the last runs: `journalctl -u tabkit-postgres-backup -u backup-heartbeat -n 50`.
3. Start a backup now: `systemctl start tabkit-postgres-backup.service`.
4. Check it: `pgbackrest-env pgbackrest --stanza=main info`.
5. If the backup passed but the heartbeat failed, check `HEARTBEAT_URL` in `/var/lib/secrets/heartbeat.env`.
6. Check that the monitor gets the heartbeat.

## Escalate

If two nightly backups fail in a row, follow [the WAL archiving runbook](wal-archiving-failing.md) to check the repository.
