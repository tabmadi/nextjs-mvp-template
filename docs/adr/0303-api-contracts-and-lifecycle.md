# ADR-0303: Public API

- **Status:** Accepted
- **Related:** [ADR-0000](0000-foundations.md), [ADR-0300](0300-data.md), [ADR-0304](0304-identity-and-authorization.md)
- **Decides:** The public API: bearer credentials, a contract for each endpoint, a date version in a header, public docs, RFC 9457 errors, idempotent writes, and signed webhooks.

## Context

Customers call the API from code, CI, and agents that this repo does not deploy. That code changes on its own schedule, so a change to the API can break it without notice. A network failure can end a request after the server did its work, and the client cannot tell. So a client retries, and a retried write must not run twice. [ADR-0304](0304-identity-and-authorization.md) decides how a credential is stored. This ADR decides how the API uses it.

## Decision drivers

1. **Safe retries.** A retried write does its work once.
2. **One contract.** Every endpoint authenticates, limits, and fails in the same way.
3. **No leaks.** A response never holds a field that the API does not promise.
4. **No new server.** The API runs in the app and its PostgreSQL, per [ADR-0000](0000-foundations.md).
5. **Stable clients.** A client names the contract that it was written against, and a breaking change never reaches it silently.
6. **Readable docs.** Anyone can read the contract in a browser, and the page loads nothing from another origin.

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

### The version of the contract

| Option | 5 Stable clients | Verdict |
| --- | --- | --- |
| A number in the path, such as `/api/v1/notes` | Partly. One breaking change moves every URL, so a client changes each call | Rejected. The URL of a resource changes with its contract |
| An optional date header, with the latest date as the default | No. A client that sends no date gets each breaking change | Rejected on driver 5 |
| A date stored for each credential, which a request can override | Yes, but the date is hidden state that a reader of the request cannot see | Rejected. It adds a column and a setting for no gain at this size |
| **A required date header, `Api-Version`** | **Yes. Each request names its contract, and a missing date fails at once** | **Chosen** |

Sources:

- [Stripe API versioning](https://docs.stripe.com/api/versioning) and [GitHub REST API versions](https://docs.github.com/en/rest/about-the-rest-api/api-versions), which name a version with a date in a header.
- [RFC 9110, section 12.5.5](https://www.rfc-editor.org/rfc/rfc9110#section-12.5.5), for `Vary`.

### Serving an older date

| Option | 4 No new server | Verdict |
| --- | --- | --- |
| **Expand and contract** | **Yes** | **Chosen first.** The new field joins the old one, and the old one goes when no client reads it. No date is added. It cannot change the meaning of a field |
| **Step-back changes in one layer** | **Yes** | **Chosen for a true break.** Handlers produce only the latest shape. One function per breaking change maps a response back one date. Stripe serves its old versions this way |
| The old build kept deployed, routed by the date | No. A second app runs for each live date | Rejected on driver 4 |
| A gateway that rewrites the body | No. A gateway runs in front of the app | Rejected on driver 4 |
| A version check in each handler | Yes | Rejected. Business logic and old shapes mix, and no handler stays readable |

Sources:

- [Stripe, APIs as infrastructure](https://stripe.com/blog/api-versioning), for step-back version change modules.
- [Introduce Version Mediator](https://interface-refactoring.github.io/refactorings/introduceversionmediator), for the gateway shape.
- [Google AIP-180](https://google.aip.dev/180), for backward compatible changes.
- [RFC 9745](https://www.rfc-editor.org/rfc/rfc9745), for `Deprecation`, and [RFC 8594](https://www.rfc-editor.org/rfc/rfc8594), for `Sunset`.

### Paging a list

| Option | A row added during a read | Cost on Postgres | Verdict |
| --- | --- | --- | --- |
| **An opaque cursor of the last item** | **no row is skipped or read twice** | an index range scan, at any depth | **Chosen.** The way Stripe and GitHub page a list. No jump to page N and no total count *(reasoned)* |
| `offset` and `limit` | a row moves to the next page, so a reader skips or repeats it | the database reads and drops every row before the offset | Jumps to page N. Deep pages get slow |
| A page number | the same as `offset` | the same as `offset` | A friendlier URL for a UI, with the same faults |

| Option for the body | Verdict |
| --- | --- |
| **An object with `items` and the cursor of the next page** | **Chosen.** One shape for every list, so a generated client shares one pager, and the body can gain a field later |
| A bare array, and the next page in a `Link` header, per RFC 8288 | The body never changes shape, but a client must read a header, and a generated client handles it poorly |

### The viewer of the public docs

| Option | 6 Readable docs | Weight | Requests to another origin, measured under the CSP | Verdict |
| --- | --- | --- | --- | --- |
| No viewer. The reader opens the JSON | No. A reader without a tool sees raw JSON | none | none | Rejected on driver 6 |
| Swagger UI | Yes | 1.8 MB, a style sheet, and an init script | its validator, unless turned off | Rejected. Heavier, in three parts |
| Stoplight Elements | Yes | 2.1 MB and a style sheet | not measured | Rejected. Heavier, in two parts |
| Redoc 3 | Yes | 2.5 MB, one file | telemetry unless turned off, and its logo always | Rejected. A request that no option stops |
| Scalar | Yes | 4.9 MB, one file | none | Rejected. The heaviest, with an AI agent and a request client to turn off |
| **RapiDoc** | **Yes** | **0.74 MB, one file, no dependencies** | **none** | **Chosen. The lightest. Its request console and search turn off** |

Sources:

- [RapiDoc](https://github.com/rapi-doc/RapiDoc), [Redoc](https://github.com/Redocly/redoc), [Scalar](https://github.com/scalar/scalar), [Swagger UI](https://github.com/swagger-api/swagger-ui), [Stoplight Elements](https://github.com/stoplightio/elements).

## Decision

Each endpoint has a contract in `src/server/http/contracts.ts`: its method, its path, the Zod schema of its body, and the Zod schema of each response. `readRoute`, `listRoute`, and `writeRoute` of `src/server/http/contract.ts` run it. They check the request and filter the response. Only their `reply` function makes a response, and it removes each field that the schema does not name. A write filters its response before it stores the response. A response that does not match its schema gives a 500 and rolls back the work.

A contract checks the shape of a request. A business rule stays in the domain, per [ADR-0300](0300-data.md).

A path holds no version. Every endpoint is under `/api/`, and its URL stays the same when its contract changes.

Property names on the wire are snake_case, as in the Zalando guidelines and the sovereign platform, so `created_at` and `next_cursor` read the same in both. A list pages with a cursor. Its contract is a `ListContract`, and `listRoute` runs it. The query takes `limit`, at most 100 and 20 when absent, and `cursor`. The body is `{ "items": [...], "next_cursor": "..." }`, newest first. `next_cursor` names the last item of the page, and the last page has none. A client sends it back as `cursor` and never reads it. A `limit` out of range or a cursor that the API did not give gets 400. The notes cursor holds the time and the id of the last note, because two notes can share a time.

The helpers wrap the handler in `withApiCredential` of `src/server/http/api.ts`. The wrapper first reads `Api-Version`, a date that names the contract of the request. `API_VERSIONS` in `src/server/http/versions.ts` lists the known dates, and the first is `2026-12-24`. A missing or unknown date gets 400, with no work done.

Each later response, success or error, echoes the resolved date in `Api-Version`. `respond` of `src/server/http/problem.ts` adds `Vary: Api-Version` to every response of the API, so a cache keys on the date. The date comes from the request alone. No credential or organization stores one.

A change that adds an endpoint, an optional input, or a response field keeps the date. A change that removes or renames a field, changes a type, or adds a required input is breaking. A breaking change tries expand and contract first: the new field joins the old one, and the old one goes when no client reads it. A true break adds a new date. The API then also serves the date before it, through a step-back layer:

1. **A handler writes only the latest shape.** No handler compares dates.
2. **Each breaking change is one `Change` value.** It holds the date that introduced it, the routes that it touches, a doc line, and two functions. `down` maps a response back one date, and `up` maps an old request forward.
3. **`respond` compares dates.** It walks the changes from newest to oldest, stops at the date of the request, and applies `down` to the body.

```ts
type Change = {
  date: string;
  routes: string[];
  doc: string;
  down: (body: Record<string, unknown>) => void;
  up?: (body: Record<string, unknown>) => void;
};

const renameText: Change = {
  date: "2027-03-01",
  routes: ["GET /api/notes"],
  doc: "`text` is renamed to `body`.",
  down: (b) => {
    b.text = b.body;
    delete b.body;
  },
};

const changes: Change[] = [renameText]; // newest first
```

Each change knows only the date before it, so a client two dates behind gets two steps in order. A change of behavior cannot be mapped, so only there a handler reads the date. Each `down` and `up` has a test, and the `doc` lines are the migration notes. After the sunset, the old date leaves `API_VERSIONS` and its `Change` leaves the list. A response to the old date carries `Deprecation` per RFC 9745, `Sunset` per RFC 8594, and a `Link` to the notes. The log records the date of each request, so the team sees who still sends the old one.

The wrapper then reads `Authorization: Bearer sk_...`, finds the active credential, and applies a limit of 300 requests a minute to each credential. A credential acts as a member of its organization, so it reads and writes data but never manages the organization.

Every error is [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details, served as `application/problem+json`, by `src/server/http/problem.ts`. It has `type`, `title`, `status`, and `detail`. `type` is `about:blank`, except where two errors share a status. That case takes a URN, `urn:problem-type:<kind>`, so a client can branch on it:

| Status | `type` | When |
| --- | --- | --- |
| 400 | `urn:problem-type:invalid_api_version`, `urn:problem-type:invalid_json`, `urn:problem-type:invalid_idempotency_key`, `urn:problem-type:invalid_query`, `urn:problem-type:invalid_cursor` | The date is missing or unknown, or the request is malformed |
| 401 | `about:blank` | The credential is missing, unknown, or revoked |
| 409 | `about:blank` | The first request with this Idempotency-Key still runs |
| 422 | `urn:problem-type:invalid_request`, a kind of the resource, or `urn:problem-type:idempotency_key_reused` | The body does not match the contract, the input fails a rule, or the key came with another body |
| 429 | `about:blank` | The credential sent too many requests |
| 500 | `about:blank` | The app failed |

A write that the client may retry runs through `idempotent`. One transaction takes an advisory lock on the key, does the work, and stores the status and the body in `idempotency_keys`. So the work and its response commit together. If the app stops first, neither exists and the lock is free.

A retry with the same key and body gets the stored response. A retry with another body gets 422, and a retry during the first run gets 409. A server error rolls the transaction back, so a retry runs again. A key belongs to one organization and one route, which is the method and the path.

The operation receives the database of the transaction and does all its database work on it. A write with no key also runs in one transaction. A transaction cannot roll back an email or a call to another service. Such an effect needs its own protection against a repeat.

The docs are public. `GET /api/openapi.json` returns the OpenAPI document of every contract, with no credential. Each operation in it declares `Api-Version` as a required header. `/docs/api` is a static page that renders the document with RapiDoc, read-only, with no request console and no search.

The file comes from the pinned `rapidoc` package. The build copies it into `public/`, so the app serves it from its own origin and no CDN serves it. The page has the Content-Security-Policy of every other page.

The app sets the Next.js `deploymentId` to the build version, which is the commit of the flake. A tab from an older build then does a full reload on its next navigation.

A webhook is signed with HMAC-SHA256 over the timestamp and the body, in the `Webhook-Signature` header, per `src/server/domain/webhooks.ts`. A receiver rejects a signature older than five minutes. The app never delivers a webhook to a private, loopback, or link-local address.

## Consequences

- A write holds one database connection until its work ends, so a slow operation uses up the pool.
- Two keys can share one lock value. Then one request gets 409 and succeeds on a retry.
- Each idempotent write adds a row. A job that deletes old rows is the project's to add when the table grows.
- A client that sends no key gets no retry safety. The API accepts such a write.
- A client must send `Api-Version` on each call, so a quick test with `curl` needs one more header.
- Anyone can read the contract. A project that keeps an endpoint secret keeps it out of the public API.
- The notes API is the sample endpoint. A project replaces it with its own resources and keeps the wrapper.

## Rules

- Every endpoint under `/api/` except the OpenAPI document and the health check has a contract and runs through `readRoute`, `listRoute`, or `writeRoute`. `(CI: ci)`
- A path of the API holds no version.
- A property name on the wire is snake_case, such as `created_at` and `next_cursor`. The code maps a camelCase field to it in the view. `(ref: Zalando RESTful API Guidelines)`
- A list pages with an opaque cursor. It takes `limit`, at most 100 and 20 when absent, and `cursor`, and answers `items` newest first with `next_cursor` while more follow. A list never answers a bare array or takes an offset. `(CI: ci)`
- Every request to an endpoint with a contract sends `Api-Version` with a date of `API_VERSIONS`. A missing or unknown date gets 400 with the type `urn:problem-type:invalid_api_version`. `(CI: ci)`
- Every response after the date resolves echoes it in `Api-Version`, and every API response carries `Vary: Api-Version`. `(CI: ci)`
- A breaking change of a contract adds a new date, and the API serves that date and the one before it. One `Change` value maps a response back one date, and only `respond` compares dates.
- A request schema is a `strictObject`. A response schema is never a `looseObject`, `z.any`, or `z.unknown`, because those keep extra fields.
- Every API route except the OpenAPI document and the health check runs through `withApiCredential`. No route reads the `Authorization` header itself.
- The OpenAPI document and `/docs/api` need no credential. The page loads the RapiDoc file of the pinned package from this origin, and no file from another origin. `(CI: ci)`
- The Next.js `deploymentId` is the build version.
- Every API error is RFC 9457 problem details, served as `application/problem+json`. `type` is `about:blank`, except where two errors share a status, which takes a `urn:problem-type:` URN. `(ref: RFC 9457)`
- A credential acts as a member of its organization.
- A write that a client may retry accepts `Idempotency-Key`. A retry with the same key and body returns the first response, and the work runs once.
- An operation in `idempotent` does all its database work on the connection that it receives. It sends no email and calls no other service.
- A webhook carries an HMAC-SHA256 signature over its timestamp and body, and is never delivered to a private, loopback, or link-local address.
