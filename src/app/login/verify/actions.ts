"use server";

import { headers } from "next/headers";
import { RedirectType, redirect } from "next/navigation";
import { formText } from "@/app/form-text";
import { getAuth } from "@/auth";
import { CODE_WRONG, normalizeCode } from "@/server/domain/two-factor";
import { securityEvent } from "@/server/security-log";
import { codeError } from "@/server/services/two-factor";

export type CodeState = { error: string | null };

// The second step of sign-in: the code of the authenticator app turns the challenge into a session.
export async function verifyAction(_previous: CodeState, formData: FormData): Promise<CodeState> {
  const code = normalizeCode(formText(formData, "code"));
  if (!code) {
    return { error: CODE_WRONG };
  }
  try {
    await getAuth().api.verifyTOTP({ body: { code }, headers: await headers() });
  } catch (error) {
    const message = codeError(error);
    if (message) {
      securityEvent("sign_in_failed", { reason: "wrong_code", factor: "totp" });
      return { error: message };
    }
    throw error;
  }
  securityEvent("sign_in_succeeded", { factor: "totp" });
  return redirect("/notes", RedirectType.replace);
}
