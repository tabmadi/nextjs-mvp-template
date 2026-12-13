# A disk is almost full

A full disk stops PostgreSQL and the app.

## What to do

1. On the host, run `df -h` and `du -xh --max-depth=2 /var/lib | sort -h | tail`.
2. Free old system generations: `nix-collect-garbage --delete-older-than 14d`.
3. Check the size of `/var/lib/pgbackrest` and of the WAL folder of PostgreSQL.
4. If WAL collects, follow [the WAL archiving runbook](wal-archiving-failing.md).
5. If the disk is too small, move the host to a larger disk at the provider.
