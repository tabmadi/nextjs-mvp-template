import { beforeEach, describe, expect, test as it } from "vitest";
import { createAuth } from "@/server/auth";
import { endOtherSessions, endSession, openSessions } from "@/server/services/sessions";
import { registerActor, resetDatabase } from "../helpers";

beforeEach(resetDatabase);

const password = "correct horse battery";
const auth = createAuth();
const api: Parameters<typeof openSessions>[0] = {
  api: {
    listSessions: async (request) => await auth.api.listSessions(request),
    getSession: async (request) => await auth.api.getSession(request),
    revokeSession: async (request) => await auth.api.revokeSession(request),
    revokeOtherSessions: async (request) => await auth.api.revokeOtherSessions(request),
  },
};

async function signIn(email: string): Promise<Headers> {
  const res = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
  return new Headers({ cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "" });
}

describe("own sessions", () => {
  it("ACC-035 a user sees both sessions and ends the other one", async () => {
    await registerActor("erin@example.com");
    const here = await signIn("erin@example.com");
    const there = await signIn("erin@example.com");
    const view = await openSessions(api, here);
    expect(view).toHaveLength(2);
    const other = view.find((s) => !s.current);
    expect(await endSession(api, here, other?.id ?? "")).toBe(true);
    expect(await auth.api.getSession({ headers: there })).toBeNull();
    expect(await auth.api.getSession({ headers: here })).not.toBeNull();
  });

  it("ACC-035 a user cannot end a session of another user, and can end every other own one", async () => {
    await registerActor("erin@example.com");
    await registerActor("finn@example.com");
    const erin = await signIn("erin@example.com");
    const erinPhone = await signIn("erin@example.com");
    const finn = await signIn("finn@example.com");
    const finnSession = (await openSessions(api, finn))[0]?.id ?? "";
    expect(await endSession(api, erin, finnSession)).toBe(false);
    expect(await auth.api.getSession({ headers: finn })).not.toBeNull();
    await endOtherSessions(api, erin);
    expect(await auth.api.getSession({ headers: erinPhone })).toBeNull();
    expect(await auth.api.getSession({ headers: erin })).not.toBeNull();
  });
});
