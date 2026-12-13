# Runbooks

One runbook for each alert of the outside monitor of the self-hosted mode, per [ADR-0211](../../adr/0211-self-hosted-mode.md). Each alert links to its runbook.

| Runbook | Alerts when |
| --- | --- |
| [site-down](site-down.md) | `GET /api/health/live` on the site does not answer `200` |
| [backup-missed](backup-missed.md) | No backup heartbeat arrives for more than 26 hours |

[disk-full](disk-full.md) and [wal-archiving-failing](wal-archiving-failing.md) are steps that both runbooks reach.
