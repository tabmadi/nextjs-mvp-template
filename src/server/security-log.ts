import "server-only";

/**
 * One security event as one JSON line on stderr, per ADR-0304 and OWASP ASVS 5.0 V16.3. The log store of the host
 * keeps it. A field never holds a password, a token, or a credential secret.
 */
export function securityEvent(
  event: string,
  fields: Record<string, string | number | null> = {},
): void {
  console.warn(
    JSON.stringify({
      time: new Date().toISOString(),

      type: "security",
      event,
      ...fields,
    }),
  );
}
