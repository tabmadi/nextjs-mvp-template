# Accounts requirements

- **Prefix:** ACC

What the accounts module does, per [ADR-0602](../adr/0602-behaviour-requirements.md) and [ADR-0304](../adr/0304-identity-and-authorization.md).

## Registration

| ID | Requirement |
| --- | --- |
| ACC-001 | The app trims and lowercases an email before it stores or compares it. |
| ACC-002 | If an email has no at sign or more than one, has no dotted domain, or holds a character outside ASCII, the app rejects it. |
| ACC-003 | The app accepts a new password of 12 or more characters, with no composition rule, and counts characters, not bytes. |
| ACC-004 | If a password is longer than 1024 bytes, the app rejects it. |
| ACC-005 | If a new password contains the email or its local part, the app rejects it. |
| ACC-033 | If a new password is one of the 10,000 most common passwords of 12 or more characters, in any case, the app rejects it. |
| ACC-006 | If a registration has more than one fault, the app reports every fault at once and creates nothing. |
| ACC-007 | When a person registers, the app creates a personal organization with that user as its owner. |
| ACC-008 | The app stores a password only as an Argon2id PHC hash in a credential account. |
| ACC-009 | If an email is already registered, in any case, the app rejects the registration. |

## Sign-in and sessions

| ID | Requirement |
| --- | --- |
| ACC-010 | When a user signs in with the right password, the app opens a session. |
| ACC-011 | The app applies no password policy at sign-in, so a password from an older policy still works. |
| ACC-012 | If the email is unknown or the password is wrong, the app gives the same error. |
| ACC-013 | If a sign-in names an unknown email, the app creates no user. |
| ACC-014 | If a client signs up through Better Auth directly, the app refuses it, so every user comes from registration. |
| ACC-015 | When the app ends the sessions of a user, it ends every session it issued to that user. |
| ACC-035 | The app shows a signed-in user every open session of their own, and ends any one of them or every other one. The page never shows a session token. |
| ACC-034 | The app ends a session after 7 days with no use, and 30 days after sign-in even while it is in use. |

## Second factor

| ID | Requirement |
| --- | --- |
| ACC-022 | The app stores the secret of a second factor only in encrypted form. |
| ACC-023 | When a user turns on a second factor, the app ends every other session of that user. |
| ACC-024 | While a user has a second factor, the app opens a session only after a valid code. |
| ACC-025 | The app accepts each code of a second factor only once, and rejects a wrong code. |
| ACC-026 | The app turns off a second factor only after the password of the user. |

## Password reset

| ID | Requirement |
| --- | --- |
| ACC-027 | If a reset names an unknown email, the app gives the same answer and sends no mail. |
| ACC-028 | When a user follows a reset link, the app sets the new password once, and the link then stops working. |
| ACC-029 | When a reset sets a password, the app ends every session of the user and sends a notice. |
| ACC-030 | If a reset link is older than 30 minutes, the app rejects it. |

## Password change

| ID | Requirement |
| --- | --- |
| ACC-031 | When a signed-in user gives the current password and a new one, the app sets the new password. It ends every other session of the user. |
| ACC-032 | If the current password is wrong, or the new password breaks the password rules, the app refuses the change and keeps the old password. |

## Organizations

| ID | Requirement |
| --- | --- |
| ACC-016 | The app lets a member read and create notes in the organization of the member. |
| ACC-017 | If an actor acts in another organization, the app denies the action. |
| ACC-018 | The app lets only an owner or an admin manage an organization. |

## API credentials

| ID | Requirement |
| --- | --- |
| ACC-019 | The app gives a new API credential a prefixed secret with at least 128 random bits. |
| ACC-020 | The app stores only a hash of an API credential, and the hash verifies the same secret. |
| ACC-021 | The app never gives two API credentials the same secret. |
