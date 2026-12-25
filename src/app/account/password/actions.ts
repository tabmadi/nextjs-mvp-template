"use server";

import { headers } from "next/headers";
import { RedirectType, redirect } from "next/navigation";
import { formText } from "@/app/form-text";
import { getAuth } from "@/auth";
import { changePassword } from "@/server/services/password-change";

export type ChangeState = { error: string | null };

export async function changeAction(
  _previous: ChangeState,
  formData: FormData,
): Promise<ChangeState> {
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) {
    return redirect("/login");
  }
  const next = formText(formData, "password");
  if (next !== formText(formData, "confirm")) {
    return { error: "The two passwords differ. Type the same password twice." };
  }
  const error = await changePassword(getAuth(), requestHeaders, {
    email: session.user.email,
    current: formText(formData, "current"),
    next,
  });
  if (error) {
    return { error };
  }
  return redirect("/notes", RedirectType.replace);
}
