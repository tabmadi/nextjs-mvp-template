import "server-only";

import { type Database, getDb } from "../db/client";
import type { Note } from "../db/schema";
import { type Actor, allowed, ForbiddenError } from "../domain/authorization";
import { type FieldError, type NoteInput, validateNote } from "../domain/notes";
import { insertNote, listNotes, type NoteKey, pageNotes } from "../repositories/notes";

export type CreateNoteResult = { ok: true; note: Note } | { ok: false; errors: FieldError[] };

export async function createNote(
  actor: Actor,
  input: NoteInput,
  db: Database = getDb(),
): Promise<CreateNoteResult> {
  if (!allowed(actor, "note:create", { organizationId: actor.organizationId })) {
    throw new ForbiddenError("note:create");
  }
  const errors = validateNote(input);
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const note = await insertNote(db, {
    organizationId: actor.organizationId,
    title: input.title.trim(),
    body: input.body.trim(),
  });
  return { ok: true, note };
}

export async function recentNotes(actor: Actor): Promise<Note[]> {
  if (!allowed(actor, "note:read", { organizationId: actor.organizationId })) {
    throw new ForbiddenError("note:read");
  }
  return await listNotes(getDb(), actor.organizationId, 20);
}

export type NotePage = { notes: Note[]; next: NoteKey | null };

/** One page of the notes of the organization of the actor, per ADR-0303. `next` is the key of the last note while more follow. */
export async function notePage(
  actor: Actor,
  limit: number,
  after: NoteKey | null,
): Promise<NotePage> {
  if (!allowed(actor, "note:read", { organizationId: actor.organizationId })) {
    throw new ForbiddenError("note:read");
  }
  const rows = await pageNotes(getDb(), actor.organizationId, limit + 1, after);
  const notes = rows.slice(0, limit);
  const last = notes.at(-1);
  return {
    notes,
    next: rows.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null,
  };
}
