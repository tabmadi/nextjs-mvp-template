# ADR-0303: Public API

- **Status:** Accepted
- **Decides:** The public API: bearer credentials, a contract for each endpoint, RFC 9457 errors, idempotent writes, and signed webhooks.

## Context

Customers call the API from code, CI, and agents that this repo does not deploy. A network failure can end a request after the server did its work, and the client cannot tell. So a client retries, and a retried write must not run twice. [ADR-0304](0304-identity-and-authorization.md) decides how a credential is stored. This ADR decides how the API uses it.

## Decision drivers

1. **Safe retries.** A retried write does its work once.
2. **One contract.** Every endpoint authenticates, limits, and fails in the same way.
3. **No leaks.** A response never holds a field that the API does not promise.
4. **No new server.** The API runs in the app and its PostgreSQL, per [ADR-0000](0000-foundations.md).

## Considered options

### Retries of a write

| Option | 1 Safe retries | 4 No new server | Verdict |
| --- | --- | --- | --- |
| No support. The client checks before it retries | No. The check and the retry can race | Yes | Rejected on driver 1 |
| A natural key on each resource | Only for resources that have one | Yes | Rejected. A note has no natural key |
| **An `Idempotency-Key` header, with the stored response in PostgreSQL** | **Yes, for every write** | **Yes** | **Chosen** |

Sources:

- [The Idempotency-Key HTTP header field](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/), an IETF draft.

### The contract of an endpoint

Each option received the same planted mistakes. One of them returned a whole database row. The type checker missed that mistake in every option.

| Option | 2 One contract | 3 No leaks | 4 No new server | Verdict |
| --- | --- | --- | --- | --- |
| Checks by hand in each handler | No | No. The extra field reached the client | Yes | Rejected on drivers 2 and 3 |
| Hono with `@hono/zod-openapi` | Yes | No. The extra field reached the client | A second router in the app | Rejected on driver 3 |
| oRPC | Yes | Yes. It removed the extra field | A second router in the app | Rejected. Its default errors have another shape |
| **Zod with `zod-openapi`, in a small helper** | **Yes** | **Yes. It removed the extra field** | **Yes** | **Chosen** |

Sources:

- [Zod](https://zod.dev/), [zod-openapi](https://github.com/samchungy/zod-openapi), [Hono Zod OpenAPI](https://hono.dev/examples/zod-openapi), [oRPC](https://orpc.dev/).
- The comparison is our own, on one sample endpoint. It has no public source.

## Decision

Each endpoint has a contract in `src/server/http/contracts.ts`: its method, its path, the Zod schema of its body, and the Zod schema of each response. `readRoute` and `writeRoute` of `src/server/http/contract.ts` run it. They check the request and filter the response. Only their `reply` function makes a response, and it removes each field that the schema does not name. A write filters its response before it stores the response. A response that does not match its schema gives a 500 and rolls back the work.

A contract checks the shape of a request. A business rule stays in the domain, per [ADR-0300](0300-data.md). `GET /api/v1/openapi.json` returns the OpenAPI document of every contract, and it needs a credential.

Both helpers wrap the handler in `withApiCredential` of `src/server/http/api.ts`. The wrapper reads `Authorization: Bearer sk_...`, finds the active credential, and applies a limit of 300 requests a minute to each credential. A credential acts as a member of its organization, so it reads and writes data but never manages the organization.

Every error is [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details, served as `application/problem+json`, by `src/server/http/problem.ts`. It has `type`, `title`, `status`, and `detail`. `type` is `about:blank`, except where two errors share a status. That case takes a URN, `urn:problem-type:<kind>`, so a client can branch on it:

| Status | `type` | When |
| --- | --- | --- |
| 400 | `urn:problem-type:invalid_json`, `urn:problem-type:invalid_idempotency_key` | The request is malformed |
| 401 | `about:blank` | The credential is missing, unknown, or revoked |
| 409 | `about:blank` | The first request with this Idempotency-Key still runs |
| 422 | `urn:problem-type:invalid_request`, a kind of the resource, or `urn:problem-type:idempotency_key_reused` | The body does not match the contract, the input fails a rule, or the key came with another body |
| 429 | `about:blank` | The credential sent too many requests |
| 500 | `about:blank` | The app failed |

A write that the client may retry runs through `idempotent`. One transaction takes an advisory lock on the key, does the work, and stores the status and the body in `idempotency_keys`. So the work and its response commit together. If the app stops first, neither exists and the lock is free.

A retry with the same key and body gets the stored response. A retry with another body gets 422, and a retry during the first run gets 409. A server error rolls the transaction back, so a retry runs again. A key belongs to one organization and one route, which is the method and the path.

The operation receives the database of the transaction and does all its database work on it. A write with no key also runs in one transaction. A transaction cannot roll back an email or a call to another service. Such an effect needs its own protection against a repeat.

A webhook is signed with HMAC-SHA256 over the timestamp and the body, in the `Webhook-Signature` header, per `src/server/domain/webhooks.ts`. A receiver rejects a signature older than five minutes. The app never delivers a webhook to a private, loopback, or link-local address.

## Consequences

- A write holds one database connection until its work ends, so a slow operation uses up the pool.
- Two keys can share one lock value. Then one request gets 409 and succeeds on a retry.
- Each idempotent write adds a row. A job that deletes old rows is the project's to add when the table grows.
- A client that sends no key gets no retry safety. The API accepts such a write.
- The notes API is the sample endpoint. A project replaces it with its own resources and keeps the wrapper.

## Rules

- Every endpoint under `/api/v1/` except the OpenAPI document has a contract and runs through `readRoute` or `writeRoute`. `(CI: ci)`
- A request schema is a `strictObject`. A response schema is never a `looseObject`, `z.any`, or `z.unknown`, because those keep extra fields.
- Every API route runs through `withApiCredential`. No route reads the `Authorization` header itself.
- Every API error is RFC 9457 problem details, served as `application/problem+json`. `type` is `about:blank`, except where two errors share a status, which takes a `urn:problem-type:` URN. `(ref: RFC 9457)`
- A credential acts as a member of its organization.
- A write that a client may retry accepts `Idempotency-Key`. A retry with the same key and body returns the first response, and the work runs once.
- An operation in `idempotent` does all its database work on the connection that it receives. It sends no email and calls no other service.
- A webhook carries an HMAC-SHA256 signature over its timestamp and body, and is never delivered to a private, loopback, or link-local address.
