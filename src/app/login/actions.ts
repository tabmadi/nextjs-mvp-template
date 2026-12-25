"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { RedirectType, redirect } from "next/navigation";
import { formText } from "@/app/form-text";
import { getAuth } from "@/auth";
import { parseLoginInput } from "@/server/domain/accounts";
import { securityEvent } from "@/server/security-log";

// `email` refills the field: React resets a form after its action, and a failed sign-in keeps what the user typed.
export type LoginFormState = { error: string | null; email?: string };

export async function loginAction(
  _previous: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const input = parseLoginInput(formText(formData, "email"), formText(formData, "password"));
  if (!input) {
    return { error: "Enter your email and password.", email: formText(formData, "email") };
  }
  let result: Awaited<ReturnType<ReturnType<typeof getAuth>["api"]["signInEmail"]>>;
  try {
    result = await getAuth().api.signInEmail({ body: input, headers: await headers() });
  } catch (error) {
    if (isAPIError(error)) {
      // One message for an unknown email, a malformed email, and a wrong password, so the page does not reveal accounts.
      const wrong = ["INVALID_EMAIL_OR_PASSWORD", "INVALID_EMAIL"].includes(
        String(error.body?.code),
      );
      securityEvent("sign_in_failed", {
        reason: wrong ? "wrong_credentials" : String(error.body?.code),
      });
      return {
        email: input.email,
        error: wrong
          ? "The email or the password is wrong."
          : "Sign-in is not available. Try again later.",
      };
    }
    throw error;
  }
  // A user with a second factor gets a session only after a code, per ADR-0304.
  if ("twoFactorRedirect" in result && result.twoFactorRedirect === true) {
    securityEvent("sign_in_password_ok", { factor: "password", next: "second_factor" });
    return redirect("/login/verify", RedirectType.replace);
  }
  securityEvent("sign_in_succeeded", { user: result.user.id, factor: "password" });
  // A replace removes /login from the history, so the back button never returns to it after sign-in.
  return redirect("/notes", RedirectType.replace);
}
