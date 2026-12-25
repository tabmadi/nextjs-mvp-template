import "server-only";

/** The calls of Better Auth that the sessions page uses, so a test can pass a fake. */
export type SessionsApi = {
  api: {
    listSessions: (request: { headers: Headers }) => Promise<
      Array<{
        id: string;
        token: string;
        createdAt: Date;
        updatedAt: Date;
        userAgent?: string | null | undefined;
      }>
    >;
    getSession: (request: { headers: Headers }) => Promise<{ session: { id: string } } | null>;
    revokeSession: (request: { body: { token: string }; headers: Headers }) => Promise<unknown>;
    revokeOtherSessions: (request: { headers: Headers }) => Promise<unknown>;
  };
};

/** One open session as the page shows it. It holds no token, so the browser never sees one, per ACC-035. */
export type SessionView = {
  id: string;
  createdAt: Date;
  lastUsed: Date;
  device: string;
  current: boolean;
};

export async function openSessions(auth: SessionsApi, headers: Headers): Promise<SessionView[]> {
  const [sessions, current] = await Promise.all([
    auth.api.listSessions({ headers }),
    auth.api.getSession({ headers }),
  ]);
  return sessions
    .map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      lastUsed: s.updatedAt,
      device: s.userAgent ?? "Unknown device",
      current: s.id === current?.session.id,
    }))
    .sort((a, b) => b.lastUsed.getTime() - a.lastUsed.getTime());
}

/** Ends one session of the user, found by its id. An id of another user finds nothing and ends nothing. */
export async function endSession(
  auth: SessionsApi,
  headers: Headers,
  id: string,
): Promise<boolean> {
  const match = (await auth.api.listSessions({ headers })).find((s) => s.id === id);
  if (!match) {
    return false;
  }
  await auth.api.revokeSession({ body: { token: match.token }, headers });
  return true;
}

/** Ends every session of the user except the one of this request. */
export async function endOtherSessions(auth: SessionsApi, headers: Headers): Promise<void> {
  await auth.api.revokeOtherSessions({ headers });
}
