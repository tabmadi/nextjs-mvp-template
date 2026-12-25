import "server-only";

import { bearerCredential } from "../domain/api-credentials";
import type { Actor } from "../domain/authorization";
import { securityEvent } from "../security-log";
import { authenticateApiCredential, runIdempotent, runWrite } from "../services/api-credentials";
import { allowAttempt } from "../services/rate-limit";
import { problem, respond } from "./problem";
import { API_VERSIONS, resolveApiVersion } from "./versions";

/** An error of the public API of ADR-0303, as RFC 9457 problem details. */
export function apiError(
  status: number,
  detail: string,
  kind?: string,
  headers?: Record<string, string>,
): Response {
  return respond(status, problem(status, detail, kind), headers);
}

const API_RATE_LIMIT = { limit: 300, windowSeconds: 60 };

export type ApiActor = Actor & { credentialId: string };
type Handler = (request: Request, actor: ApiActor) => Response | Promise<Response>;

/**
 * Resolves `Api-Version`, authenticates `Authorization: Bearer sk_...`, applies the limit of the credential, and maps errors.
 * Each response after the resolution echoes the date.
 */
export function withApiCredential(handler: Handler) {
  const authenticated = async (request: Request) => {
    const secret = bearerCredential(request.headers.get("authorization"));
    if (!secret) {
      securityEvent("api_refused", {
        status: 401,
        reason: "no_credential",
        route: routeOf(request),
      });
      return apiError(401, "Send a credential as `Authorization: Bearer sk_...`.");
    }
    const actor = await authenticateApiCredential(secret);
    if (!actor) {
      securityEvent("api_refused", {
        status: 401,
        reason: "unknown_credential",
        route: routeOf(request),
      });
      return apiError(401, "This credential is unknown or revoked.");
    }
    if (!(await allowAttempt("api:credential", actor.credentialId, API_RATE_LIMIT))) {
      return apiError(429, "Too many requests. Retry in one minute.", undefined, {
        "retry-after": "60",
      });
    }
    try {
      return await handler(request, actor);
    } catch (error) {
      console.error("api error", error);
      return apiError(500, "Something failed on our side. Retry the request.");
    }
  };
  return async (request: Request) => {
    const version = resolveApiVersion(request.headers.get("api-version"));
    if (!version) {
      const known = API_VERSIONS.map((date) => `\`${date}\``).join(", ");
      return apiError(
        400,
        `Send \`Api-Version\` with a known date: ${known}.`,
        "invalid_api_version",
      );
    }
    const response = await authenticated(request);
    response.headers.set("api-version", version);
    return response;
  };
}

/** The method and the path, so one key on two routes is two writes. */
function routeOf(request: Request): string {
  return `${request.method} ${new URL(request.url).pathname}`;
}

/** Runs a write in one transaction, and once for its `Idempotency-Key` when the request sends one. */
export async function idempotent(
  request: Request,
  actor: ApiActor,
  body: string,
  operation: Parameters<typeof runWrite>[0],
): Promise<Response> {
  const key = request.headers.get("idempotency-key");
  if (key !== null && (key.length === 0 || key.length > 255)) {
    return apiError(400, "An Idempotency-Key has 1 to 255 characters.", "invalid_idempotency_key");
  }
  const result = key
    ? await runIdempotent(
        { organizationId: actor.organizationId, route: routeOf(request), key },
        body,
        operation,
      )
    : await runWrite(operation);
  return respond(result.status, result.body, key ? { "idempotency-key": key } : undefined);
}
