// A text field of a submitted form. A missing field and a file both read as an empty string.
export function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
