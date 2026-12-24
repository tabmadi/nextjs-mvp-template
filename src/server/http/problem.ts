// RFC 9457 problem details, the error body of the public API, per ADR-0303.

const TITLES: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  409: "Conflict",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

export type Problem = { type: string; title: string; status: number; detail: string };

/** The type is `about:blank`, unless two errors share a status. Then a URN names the kind, so a client can branch on it. */
export function problem(status: number, detail: string, kind?: string): Problem {
  return {
    type: kind ? `urn:problem-type:${kind}` : "about:blank",
    title: TITLES[status] ?? "Error",
    status,
    detail,
  };
}

/** A JSON response. An error goes out as `application/problem+json`. The body depends on `Api-Version`, so a cache keys on it. */
export function respond(status: number, body: unknown, headers?: Record<string, string>): Response {
  const contentType = status >= 400 ? "application/problem+json" : "application/json";
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": contentType, vary: "Api-Version", ...headers },
  });
}
