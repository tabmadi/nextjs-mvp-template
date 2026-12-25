# Requirements

What the app does, per [ADR-0602](../adr/0602-behaviour-requirements.md). One file holds the behaviour of one module of the app. A test cites each ID in its name. `just test-integration -t NOTE-005` runs the database proof of one requirement. `just test -t NOTE-002 --coverage.enabled=false` runs a unit proof, because the coverage floor holds only for the whole suite.

| File | Prefix | Module |
| --- | --- | --- |
| [accounts](accounts.md) | `ACC` | Registration, sign-in, the second factor, password reset, sessions, organizations, and API credentials |
| [api](api.md) | `API` | The public API: credentials, versions, RFC 9457 errors, idempotent writes, and the public docs |
| [security](security.md) | `SEC` | Client addresses, metrics access, rate limits, signed webhooks, and `security.txt` |
| [environment](environment.md) | `ENV` | The check of the environment variables at start |
| [notes](notes.md) | `NOTE` | The sample module: notes in an organization |
