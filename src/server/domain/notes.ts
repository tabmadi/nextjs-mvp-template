export const TITLE_MAX = 120;

export type NoteInput = { title: string; body: string };

export type FieldError = { field: keyof NoteInput; message: string };

export function validateNote(input: NoteInput): FieldError[] {
  const errors: FieldError[] = [];
  // The app stores the trimmed title, per NOTE-001, so the limit counts the trimmed title too.
  const title = input.title.trim();
  if (title.length === 0) {
    errors.push({ field: "title", message: "Title is required." });
  }
  if (title.length > TITLE_MAX) {
    errors.push({ field: "title", message: `Title must be ${TITLE_MAX} characters or fewer.` });
  }
  if (input.body.trim().length === 0) {
    errors.push({ field: "body", message: "Body is required." });
  }
  return errors;
}
