import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, test as it } from "vitest";
import { createAuth } from "@/server/auth";
import { getDb } from "@/server/db/client";
import { changePassword } from "@/server/services/password-change";
import { registerActor, resetDatabase } from "../helpers";

beforeEach(resetDatabase);

const email = "erin@example.com";
const password = "correct horse battery";
const auth = createAuth();

async function signIn(secret: string): Promise<Headers> {
  const res = await auth.api.signInEmail({ body: { email, password: secret }, asResponse: true });
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  return new Headers({ cookie });
}

const sessionCount = async (userId: string) => {
  const rows = await getDb().execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${userId}`,
  );
  return rows.rows[0]?.n;
};

describe("password change", () => {
  it("ACC-031 a change with the current password sets the new one and ends every other session", async () => {
    const actor = await registerActor(email);
    const here = await signIn(password);
    await signIn(password);
    expect(await sessionCount(actor.userId)).toBe(2);
    const next = "a different long secret";
    expect(await changePassword(auth, here, { email, current: password, next })).toBeNull();
    expect(await sessionCount(actor.userId)).toBe(1);
    await expect(auth.api.signInEmail({ body: { email, password: next } })).resolves.toBeTruthy();
  });

  it("ACC-032 a wrong current password or a short new one changes nothing", async () => {
    await registerActor(email);
    const here = await signIn(password);
    expect(
      await changePassword(auth, here, {
        email,
        current: "not the password",
        next: "a different long secret",
      }),
    ).toBe("The current password is wrong.");
    expect(await changePassword(auth, here, { email, current: password, next: "short" })).toBe(
      "Use at least 12 characters.",
    );
    await expect(auth.api.signInEmail({ body: { email, password } })).resolves.toBeTruthy();
  });
});
