# Credential register

This page records where each credential of the project lives. It **never holds a value**. It holds the home of each credential and who can open it, per [ADR-0202](../adr/0202-secrets.md).

A newcomer reads this page and knows what to ask for. A credential that is not on this page cannot be found during an incident.

**A project fills in the rows.** It changes a home when it keeps a credential somewhere else, and it adds a row in the same pull request as a new credential.

## Values that a program reads

A program reads its values from the environment. The provider of the app holds them, or the host reads them from `infra/secrets/`, which git ignores, per [ADR-0211](../adr/0211-self-hosted-mode.md). [ADR-0212](../adr/0212-delivery.md) lists the variables, so this page does not repeat them.

## Credentials that no machine reads

Each of these reaches or repairs the infrastructure of the project, so it is also held offline, per [ADR-0202](../adr/0202-secrets.md).

| Credential | What it opens | Home |
| --- | --- | --- |
| The owner account of the forge organization | the repo, its ruleset, and its members | a password manager that runs outside the project, and offline recovery codes |
| The account at the provider of the app | the running app and its environment values | a password manager that runs outside the project, and offline recovery codes |
| The SSH key of each admin of the host | the host of the self-hosted mode, per [ADR-0211](../adr/0211-self-hosted-mode.md) | the laptop of that admin, and an offline backup |
| The login of the DNS provider or the registrar | the domain of the site, and the recovery path when DNS fails | a password manager that runs outside the project, and offline recovery codes |
| The root account of the S3 backup bucket | the versioning, the Object Lock, and the lifecycle rule of the bucket, which the key of the host cannot change | offline only |
| The off-host copy of the backup passphrase, `PGBACKREST_REPO1_CIPHER_PASS` | every backup. A backup cannot be restored without it | offline, apart from the host |

**Offline means a medium with no availability dependency:** paper in a drawer, or a key kept apart from the laptop. A password manager on the project's own host is not a home, because it is lost with what it must recover.
