# Security standing

This table shows where the repo stands on each area of security. It has a row for every area, so an area that does not apply says why, and a gap shows here. When the repo adopts more security, it changes the row of that area.

A decision lives in its ADR. This table records the decision and its check, per [ADR-0203](../adr/0203-policy-enforcement.md).

| Column | Holds |
| --- | --- |
| Applies | `yes`, or `no.` and the reason |
| Target | the level that an ADR claims, or `not claimed` |
| Status | `met`, `met with a stated exception`, `gap`, `not checked`, or `does not apply` |
| Evidence | where the area is decided and checked, or `none` |
| Checked | the date of the last check, `continuous` for a check on every change, or `never` |

The first 17 rows are the chapters of [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/). `tabkit check` holds the rows and the values to this shape.

| Area | Applies | Target | Status | Evidence | Checked |
| --- | --- | --- | --- | --- | --- |
| V1 Encoding and Sanitization | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0303](../adr/0303-api-contracts-and-lifecycle.md) | never |
| V2 Validation and Business Logic | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0303](../adr/0303-api-contracts-and-lifecycle.md) | never |
| V3 Web Frontend Security | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0400](../adr/0400-frontend.md) | never |
| V4 API and Web Service | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0303](../adr/0303-api-contracts-and-lifecycle.md) | never |
| V5 File Handling | no. The app takes no file. A project that adds an upload sets this row | not claimed | does not apply | none | never |
| V6 Authentication | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0304](../adr/0304-identity-and-authorization.md) | never |
| V7 Session Management | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0304](../adr/0304-identity-and-authorization.md) | never |
| V8 Authorization | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0304](../adr/0304-identity-and-authorization.md) | never |
| V9 Self-contained Tokens | no. Sessions and API credentials are opaque, per ADR-0304 | not claimed | does not apply | none | never |
| V10 OAuth and OIDC | no. The app has no OAuth or OIDC flow | not claimed | does not apply | none | never |
| V11 Cryptography | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0304](../adr/0304-identity-and-authorization.md) | never |
| V12 Secure Communication | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0211](../adr/0211-self-hosted-mode.md) and [ADR-0212](../adr/0212-delivery.md) | never |
| V13 Configuration | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0202](../adr/0202-secrets.md) | never |
| V14 Data Protection | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0300](../adr/0300-data.md) | never |
| V15 Secure Coding and Architecture | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0110](../adr/0110-typescript.md) | never |
| V16 Security Logging and Error Handling | yes | not claimed, per [ADR-0304](../adr/0304-identity-and-authorization.md) | not checked | [ADR-0303](../adr/0303-api-contracts-and-lifecycle.md), and [the security requirements](../requirements/security.md) | never |
| V17 WebRTC | no. The app has no WebRTC | not claimed | does not apply | none | never |
| Supply chain | yes | not claimed | not checked | [ADR-0102](../adr/0102-dependency-updates.md): pinned inputs, and reviewed updates. [ADR-0212](../adr/0212-delivery.md): no vulnerability scan by default | never |
| Repository secrets | yes | the rules of [ADR-0202](../adr/0202-secrets.md) | met with a stated exception | `lint-secrets` and `lint-secrets-history` in CI, and [the credential register](credential-register.md). The scan can miss a secret in an unknown format, per ADR-0202 | continuous |
| Platform and runtime hardening | yes | not claimed | not checked | [ADR-0211](../adr/0211-self-hosted-mode.md) and [ADR-0212](../adr/0212-delivery.md) | never |
| Threat model | yes | not claimed | not checked | none | never |
| Detection and response | yes | not claimed | not checked | [the runbooks](../guide/runbooks/README.md) | never |
| Agent actions outside the repo | no. The repo runs no agent of its own | not claimed | does not apply | none | never |
| Outside assessment | yes | not claimed | not checked | none | never |
