# Environment requirements

- **Prefix:** ENV

What the check of the environment at start does, per [ADR-0602](../adr/0602-behaviour-requirements.md) and [ADR-0212](../adr/0212-delivery.md).

| ID | Requirement |
| --- | --- |
| ENV-001 | If any environment variable is missing or invalid, the app refuses to start, names every faulty variable at once, and never shows a value. |
| ENV-002 | The app treats an empty environment variable as not set. |
| ENV-003 | When an optional environment variable is not set, the app uses its default. |
| ENV-004 | The app reads each environment variable as a value of its type. |
