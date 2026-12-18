"use server";

import { revalidatePath } from "next/cache";
import { formText } from "@/app/form-text";
import { requireActor } from "@/auth";
import type { FieldError } from "@/server/domain/notes";
import { createNote } from "@/server/services/notes";

export type NoteFormState = { errors: FieldError[] };

export async function createNoteAction(
  _previous: NoteFormState,
  formData: FormData,
): Promise<NoteFormState> {
  const actor = await requireActor();
  const result = await createNote(actor, {
    title: formText(formData, "title"),
    body: formText(formData, "body"),
  });
  if (!result.ok) {
    return { errors: result.errors };
  }
  revalidatePath("/notes");
  return { errors: [] };
}
