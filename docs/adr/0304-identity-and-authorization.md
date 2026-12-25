# ADR-0304: Identity and authorization

- **Status:** Accepted
- **Related:** [ADR-0000](0000-foundations.md), [ADR-0212](0212-delivery.md), [ADR-0300](0300-data.md)
- **Decides:** Sign-in with Better Auth, the password policy, the storage of API credentials, the tenancy model, the authorization seam, no default security bar, and `security.txt`.

## Context

An MVP has real users, per [ADR-0000](0000-foundations.md). Its accounts and the API credentials of its customers move to the final product. A final product can authenticate with Ory Kratos and authorize with OpenFGA. Both are servers that a team operates, so neither runs here.

Kratos imports Argon2id hashes in the PHC string format. So users keep their passwords in a move. Kratos assigns a new identity ID on import, so a move maps each old user ID to its new one.

An API credential is different from a password. A customer stores it in code, CI, and agents that this repo does not deploy. If the final product cannot verify the same secret, every customer edits their systems.

## Decision drivers

1. **Portable accounts.** Users, their Argon2id hashes, and their organizations stay in tables that this repo owns and can export.
2. **Maintained.** The sign-in library gets new features and fixes, not security fixes only.
3. **Own pages.** The app renders every sign-in, sign-out, and registration page itself.
4. **No second service.** Nothing beyond the app and its database runs for sign-in, per [ADR-0000](0000-foundations.md).
5. **One transaction.** A user and its personal organization are created together or not at all.

## Considered options

### The sign-in library

| Option | 1 Portable accounts | 2 Maintained | 3 Own pages | 4 No second service | Verdict |
| --- | --- | --- | --- | --- | --- |
| Auth.js, with the Credentials provider | Yes | No. Security fixes only since September 2025, and version 5 never left beta | Yes | Yes | Rejected on driver 2 |
| Lucia | Yes | No. Its author ended the library in 2025 and points to a guide for writing sessions yourself | Yes | Yes | Rejected on driver 2 |
| A hosted service, such as Clerk or Auth0 | The provider holds the users | Yes | Partly | No. A vendor runs it | Rejected on drivers 1 and 4 |
| Sessions written by hand | Yes | The repo maintains them | Yes | Yes | Rejected. Session and cookie code is easy to get wrong, and a library has review |
| **Better Auth, with its Drizzle adapter** | **Yes. Its tables are ours** | **Yes** | **Yes, through server calls** | **Yes** | **Chosen** |

Sources:

- Auth.js is maintained by the Better Auth team for security fixes: [Auth.js is now part of Better Auth](https://github.com/nextauthjs/next-auth/discussions/13252).
- Lucia ends: [lucia-auth/lucia](https://github.com/lucia-auth/lucia).
- The tables and the Drizzle adapter of Better Auth: [better-auth/better-auth](https://github.com/better-auth/better-auth), in `docs/content/docs/concepts/database.mdx` and `docs/content/docs/adapters/drizzle.mdx`.

### The password hash

| Option | Strength | Portable to Kratos | Verdict |
| --- | --- | --- | --- |
| bcrypt | A 72-byte input limit, and no memory cost | Yes | Rejected on strength |
| scrypt, the default of Better Auth | Memory-hard | No import format in Kratos | Rejected on portability |
| **Argon2id as a PHC string** | **The first choice of OWASP** | **Yes** | **Chosen. Better Auth takes it as a custom hash** |

Sources:

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106).

### The authorization

| Option | 4 No second service | Moves to a relation-based model | Verdict |
| --- | --- | --- | --- |
| Role checks spread across handlers | Yes | No. Each call site changes | Rejected |
| OpenFGA or another authorization service | No | Yes | Rejected on driver 4 |
| **One pure function, `allowed`** | **Yes** | **Yes. A move replaces its body, and the call sites stay** | **Chosen** |

## Decision

### Sign-in

The application owns the tables `users`, `accounts`, `sessions`, `verifications`, and `two_factors`, so their data moves with a query. Better Auth reads and writes them through its Drizzle adapter. A password lives in the `credential` row of `accounts`. Better Auth signs users in and keeps their sessions. The application owns every page:

| Part | Where |
| --- | --- |
| The Better Auth configuration: the adapter, the Argon2id hash, and database sessions with an idle limit of 7 days | `src/server/auth.ts` |
| One instance per process, with the `nextCookies` plugin, created on first use | `getAuth` in `src/auth.ts` |
| Sign-in | `/login`, a server action that calls `signInEmail` of Better Auth |
| Sign-out | a button whose server action calls `signOut` of Better Auth |
| The code step of sign-in | `/login/verify`, a server action that calls `verifyTOTP` of Better Auth |
| The second factor | `/account/two-factor`, which turns a second factor on or off |
| Password reset | `/password/forgot` and `/password/reset`, server actions that call `requestPasswordReset` and `resetPassword` of Better Auth |
| Registration | `/register`, a server action that calls `register` in `src/server/services/accounts.ts` |
| The password policy, email normalization, and login input | `src/server/domain/accounts.ts` |

The sign-up of Better Auth is off, so every user comes from `register`. That service creates the user, its credential account, and its personal organization in one transaction. A hook of Better Auth runs after its own commit, so it cannot join that transaction.

The app has no route of Better Auth over HTTP. Every call is a server call from a page or a server action.

A login page that the application owns takes over guarantees that the built-in page gave by construction. Any login page, this one or a replacement, keeps these:

| Guarantee | How the app keeps it |
| --- | --- |
| A cross-site request cannot sign a user in | Next.js accepts a server action only from the origin of the app |
| A response does not reveal whether an account exists | An unknown email, a malformed email, and a wrong password show one message. For an unknown email, Better Auth still hashes the password with Argon2id, so the response time is the same |
| A user with an older password can still sign in | Login checks only that both fields are present, and the 1024-byte bound. The password policy applies where a password is set |
| No redirect leaves the app | Sign-in always goes to a fixed path. The page reads no destination from the request |
| Login never creates a user | The sign-up of Better Auth is off. A test checks that sign-in and sign-up create no user |
| An outage does not look like a wrong password | An error other than wrong credentials shows a separate message |
| The back button never traps a user in a redirect | Sign-in, sign-out, and registration redirect with `RedirectType.replace`, so `/login` and the signed-in page leave the history. `/login` does not redirect a signed-in user, so no two pages send a user to each other. A redirect that depends on the session carries `Cache-Control: no-store`, so the back and forward buttons never replay a redirect from an earlier session state. Next.js sets it on a redirect from a page. A redirect from a proxy sets it explicitly |
| A failed attempt keeps what the user typed | React resets a form after its action. The action returns the typed values, except the password, and the form refills them |

A session is a row in `sessions`, and the cookie holds its token. A session read checks the row. The limits are easy for a start, because many products are simple tools: a session ends after 7 days with no use, and 30 days after sign-in in any case. `requireActor` holds the absolute limit. A product that holds sensitive data shortens both, per OWASP ASVS 5.0 V7.1.1. `endSessions` deletes every row of a user, which ends every issued session at once.

### Passwords

| Concern | Rule |
| --- | --- |
| Hash | Argon2id, stored as a PHC string: `$argon2id$v=19$m=<memory>,t=<iterations>,p=<parallelism>$<salt>$<hash>` |
| Minimum length | 12 characters |
| Maximum length | 1024 UTF-8 bytes, which bounds the hashing cost |
| Composition rules | None. No required uppercase letter, digit, or symbol |
| Rotation | None forced |
| Similarity | A password that resembles the email of the user is rejected |
| Common passwords | A password among the 10,000 most common of 12 or more characters is rejected, in any case. `src/server/domain/common-passwords.json` holds the SHA-1 of each, from the Pwdb top million of SecLists, MIT, so the repo holds no password in clear text. `just common-passwords <file>` rebuilds it from a local copy, with no network |

The shape follows [NIST SP 800-63B](https://pages.nist.gov/800-63-3/sp800-63b.html): length carries the strength. Composition rules and forced rotation push users toward predictable patterns. This is also the policy of the sovereign profile.

The session cookie is `SameSite=Lax`, `Secure`, and `HttpOnly`. These are the defaults of Better Auth. `Secure` and the `__Secure-` prefix apply when `AUTH_URL` is an HTTPS origin.

### Second factor

A user can add a second factor: a time-based code from an authenticator app, per [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238). The two-factor plugin of Better Auth keeps the secret in `two_factors`, encrypted with `AUTH_SECRET`. A second factor is optional for each user. A product that requires it for every user sends a user without one to `/account/two-factor` from `requireActor`.

| Concern | Rule |
| --- | --- |
| Enrolment | The user confirms the password, scans the code of the app, and enters one code. The first code turns the factor on |
| Sign-in | While a user has a second factor, the password alone opens no session. `/login/verify` turns the challenge into a session |
| One use | The plugin accepts a code again inside its time window. The guard in `src/server/single-use-totp.ts` claims each code in `totp_used_codes` first, so a code works once |
| Older sessions | A session counts as verified once its user has a second factor. So enrolment ends every other session of the user |
| Attempts | Five codes for each user in five minutes. A code that fails releases its claim, so a typo never blocks the right code |
| Turning it off | The user confirms the password |

### Password reset

The reset flow of Better Auth keeps a single-use token in `verifications` for 30 minutes. The reset mail links to `/password/reset` of the app, never to a route of Better Auth. A finished reset ends every session of the user and sends a notice mail. A request for an unknown email gives the same answer and sends no mail, so the page does not show which accounts exist. Each address and each email has a request limit for each hour.

Mail goes through SMTP from `SMTP_HOST`. Without it, as on a laptop, the app writes each mail to the log.

### API credentials

An API credential is a random secret with at least 128 bits of entropy and a fixed product prefix, such as `sk_`. The prefix lets secret scanners find a leaked credential.

The database stores the SHA-256 hash of the full secret, and the first characters of the secret for display. It never stores the secret. The secret is shown once, at creation.

`newApiCredential` in `src/server/domain/api-credentials.ts` creates one. A slow hash such as Argon2id protects a guessable password. A random 128-bit secret cannot be guessed, so SHA-256 is enough. Any final product verifies the same secret with the same hash.

### Tenancy

The organization is the unit of authorization. Every protected resource belongs to an organization. A user acts only through a role in an organization.

Registration creates a personal organization in which the user is the owner, in the same transaction as the user. The service creates it, not a database trigger, so the step is visible in code. The name of a personal organization is a generic constant, never the email of the user. Membership is many to many. The schema lets a user belong to many organizations. A single shared default organization is not used.

`requireActor` in `src/auth.ts` resolves the signed-in user to an `Actor`: the user, one organization, and the role in it. It picks the oldest membership, which is the personal organization.

### The authorization seam

Every permission decision is one call:

```ts
allowed(actor, action, resource): boolean
```

`allowed` lives in `src/server/domain/`. It is a pure function, per [ADR-0300](0300-data.md). Its inputs are the actor with its membership, an action name, and the resource with its organization. Role checks happen inside `allowed` and nowhere else.

The notes example calls `allowed` before every read and write.

A move to a policy server such as OpenFGA replaces the body of `allowed`. The call sites stay.

### Security bar

**No security bar is claimed by default.** A bar is worth its cost when an outside party asks for it, such as a customer review or a regulator. Until then, the controls above are the rules of this ADR, and the claim of a bar is a claim that nobody checked.

A project that must claim a bar adopts [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) 5.0. It states the level in an ADR, and it checks the code against that level before it makes the claim.

### Vulnerability reports

**The app serves `/.well-known/security.txt`**, per [RFC 9116](https://www.rfc-editor.org/rfc/rfc9116), so a researcher finds where to report. Its contact is `SECURITY_CONTACT`, which the start check requires, per [ADR-0212](0212-delivery.md). RFC 9116 requires an `Expires` time, so the app computes it on each request, and the file never goes stale.

## Consequences

The app has no organization switcher and no invitation flow. A change that adds them changes `requireActor` and adds services. The schema stays.

A role check inside `allowed` is role-based. A product that needs a permission on one specific resource, such as a share or a per-resource role, grows the inputs of `allowed`. The call sites do not change.

A lost API credential cannot be recovered. The customer creates a new one.

A session read is a database query. The cookie cache of Better Auth would save it, but a revoked session would then live until the cache expires, so the cache is off.

## Rules

- Sign-in uses Better Auth with database sessions. The application owns its tables and every sign-in, sign-out, and registration page.
- The sign-up of Better Auth is off. Every user comes from `register`, in one transaction with its personal organization.
- The app exposes no route of Better Auth over HTTP.
- A login page accepts requests only from the origin of the app, and never creates a user.
- A login page shows one message for an unknown email and for a wrong password, and applies no password policy.
- A login page redirects only to a fixed path in the app.
- Sign-in, sign-out, and registration redirect with a history replace, not a push. The login page does not redirect a signed-in user.
- A redirect that depends on the session carries `Cache-Control: no-store`.
- A session is a row in `sessions`. Ending the sessions of a user deletes its rows.
- A session ends after 7 days with no use, and 30 days after sign-in. `(ref: OWASP ASVS 5.0 V7.3.1, V7.3.2)`
- Passwords are Argon2id hashes stored as PHC strings. `(ref: RFC 9106)`
- A password has at least 12 characters and at most 1024 UTF-8 bytes. No composition rule and no forced rotation apply. `(ref: NIST SP 800-63B)`
- A password that resembles the email of the user is rejected.
- A password among the 10,000 most common, in any case, is rejected. `(ref: OWASP ASVS 5.0 V6.2.4)`
- While a user has a second factor, sign-in opens a session only after a valid code. A code works only once.
- Enrolment in a second factor ends every other session of the user.
- A password reset token works once and for at most 30 minutes. A finished reset ends every session of the user.
- Each sign-in, failed or not, and each refused API call writes one security event through `src/server/security-log.ts`, as a JSON line with `type: security`. An event never holds a password, a token, or a secret. `(ref: OWASP ASVS 5.0 V16.3.1, V16.3.2)`
- A reset request gives the same answer for an unknown email and sends it no mail.
- The session cookie is `SameSite=Lax`, `Secure`, and `HttpOnly`. `(ref: RFC 6265bis)`
- An API credential is a random secret of at least 128 bits with a fixed product prefix. The database stores only its SHA-256 hash and a display prefix. The secret is shown once.
- Every protected resource belongs to an organization, and a user acts only through a role in an organization.
- Registration creates a personal organization with the user as owner, in the same transaction. Its name is a generic constant, never an email.
- A single shared default organization is not used.
- Every permission decision is a call to `allowed(actor, action, resource)` in `src/server/domain/`. No route handler, server action, service, or component checks a role directly.
- No security bar is claimed by default. A project that claims one adopts OWASP ASVS 5.0, states the level in an ADR, and checks the code against it first. `(ref: OWASP ASVS 5.0)`
- The app serves `/.well-known/security.txt` with the contact of `SECURITY_CONTACT` and an `Expires` time computed on each request. `(ref: RFC 9116)`
