"use server";

import { headers } from "next/headers";
import { RedirectType, redirect } from "next/navigation";
import { formText } from "@/app/form-text";
import { requireActor, sessionsApi } from "@/auth";
import { endOtherSessions, endSession } from "@/server/services/sessions";

export async function endAction(formData: FormData): Promise<void> {
  await requireActor();
  await endSession(sessionsApi(), await headers(), formText(formData, "id"));
  redirect("/account/sessions", RedirectType.replace);
}

export async function endOthersAction(): Promise<void> {
  await requireActor();
  await endOtherSessions(sessionsApi(), await headers());
  redirect("/account/sessions", RedirectType.replace);
}
