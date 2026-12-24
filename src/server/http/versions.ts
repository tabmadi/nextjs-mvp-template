/** The date of the current contract of the public API, per ADR-0303. A breaking change adds a new date. */
export const LATEST_API_VERSION = "2026-12-24";

/** The dates that `Api-Version` accepts, oldest first. */
export const API_VERSIONS = [LATEST_API_VERSION] as const;

/** The known date that `value` names, or `undefined`. */
export function resolveApiVersion(value: string | null): string | undefined {
  return API_VERSIONS.find((version) => version === value);
}
