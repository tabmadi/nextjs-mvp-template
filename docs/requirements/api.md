# API requirements

- **Prefix:** API

What the public API does, per [ADR-0602](../adr/0602-behaviour-requirements.md) and [ADR-0303](../adr/0303-api-contracts-and-lifecycle.md).

| ID | Requirement |
| --- | --- |
| API-001 | When a request sends a valid credential, the app acts as a member of the organization of the credential. |
| API-002 | If a request sends no credential, or an unknown or revoked one, the app answers 401 with RFC 9457 problem details. |
| API-003 | When a request posts a valid note, the app creates it in the organization of the credential and lists it. |
| API-004 | If a request repeats an Idempotency-Key with the same body, the app returns the first response and does the work once. |
| API-005 | If a request repeats an Idempotency-Key with another body, the app answers 422. |
| API-006 | If a request repeats an Idempotency-Key while the first request runs, the app answers 409. |
| API-007 | If the work of an Idempotency-Key fails with a server error, the app keeps no work and no response, so a retry runs again. |
| API-008 | If the app stops before it saves the response of an Idempotency-Key, it keeps no work, so a retry does the work once. |
| API-009 | If two requests use one Idempotency-Key on different routes, the app treats them as two writes. |
| API-010 | If the body of a write does not match the contract of its endpoint, the app answers 422 and does no work. |
| API-011 | When an endpoint answers, the response and its stored copy hold only the fields of the contract. |
| API-012 | If a response does not match the contract of its endpoint, the app answers 500 and keeps no work. |
| API-013 | When any client asks for the OpenAPI document, the app returns every endpoint of the public API, with no credential. |
| API-014 | When the app serves the OpenAPI document, each operation declares the `Api-Version` header as required. |
| API-015 | If an API request sends no `Api-Version` or an unknown date, the app answers 400 with RFC 9457 problem details and does no work. |
| API-016 | When an API request sends a known `Api-Version`, each response echoes the date and carries `Vary: Api-Version`. |
| API-017 | When anyone opens `/docs/api`, the app shows the OpenAPI document with no sign-in and loads no file from another origin. |
| API-018 | When a request lists a collection, the app answers at most `limit` items, newest first, and a `next_cursor` while more follow. A `cursor` set to that value answers the items that follow. |
| API-019 | If a list request sends a `limit` above 100 or a `cursor` that the app did not give, the app answers 400. The body is RFC 9457 problem details. |
