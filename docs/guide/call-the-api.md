# Call the API

This guide calls the public API from outside the app, per [ADR-0303](../adr/0303-api-contracts-and-lifecycle.md). The examples use `curl` against the dev server on `http://localhost:3000`.

`/docs/api` shows every endpoint, with no sign-in. `/api/openapi.json` is the same contract as a file.

## Create a credential

1. Sign in as an owner or an admin of the organization.
2. Open `/account/api-credentials`.
3. Enter a name, such as `CI`, and create the credential.
4. Copy the secret. It starts with `sk_`, and the app shows it once.
5. Store it in the shell: `export API_CREDENTIAL=sk_...`.

A credential acts as a member of its organization. It reads and writes notes, but it cannot manage the organization.

## Send a call

Every call sends two headers:

| Header | Value |
| --- | --- |
| `Authorization` | `Bearer` and the secret |
| `Api-Version` | a date that the API knows, such as `2026-12-24` |

List the notes. A list answers one page, newest first, as `{ "items": [...], "next_cursor": "..." }`:

```bash
curl -i "http://localhost:3000/api/notes?limit=20" \
  -H "Authorization: Bearer $API_CREDENTIAL" \
  -H "Api-Version: 2026-12-24"
```

To read the next page, send the `next_cursor` of the page as `cursor`. The last page has no `next_cursor`. A `limit` is at most 100, and 20 when absent.

Create a note. The `Idempotency-Key` makes a retry safe:

```bash
curl -i http://localhost:3000/api/notes \
  -H "Authorization: Bearer $API_CREDENTIAL" \
  -H "Api-Version: 2026-12-24" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: first-note" \
  -d '{"title":"First","body":"Text"}'
```

Each response echoes the date in `Api-Version`, and carries `Vary: Api-Version`.

## Read an error

An error is RFC 9457 problem details, served as `application/problem+json`. Send a call with no `Api-Version`:

```bash
curl -i http://localhost:3000/api/notes \
  -H "Authorization: Bearer $API_CREDENTIAL"
```

The app answers 400 with this body:

```json
{
  "type": "urn:problem-type:invalid_api_version",
  "title": "Bad Request",
  "status": 400,
  "detail": "Send `Api-Version` with a known date: `2026-12-24`."
}
```

Branch on `type` in client code. Show `detail` to a person. The table of every `type` is in ADR-0303.
