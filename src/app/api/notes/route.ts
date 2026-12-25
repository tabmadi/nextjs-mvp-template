import type { Note } from "@/server/db/schema";
import { apiError } from "@/server/http/api";
import { listRoute, writeRoute } from "@/server/http/contract";
import { createNoteContract, listNotesContract } from "@/server/http/contracts";
import { problem } from "@/server/http/problem";
import type { NoteKey } from "@/server/repositories/notes";
import { createNote, notePage } from "@/server/services/notes";

// The notes of the organization of the credential, per ADR-0303.

function view({ id, title, body, createdAt }: Note) {
  return { id, title, body, created_at: createdAt.toISOString() };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

// The cursor is opaque to a caller. It holds the time and the id of the last note of a page, because two notes can share a time.
function cursorOf({ createdAt, id }: NoteKey): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");
}

function keyOf(cursor: string): NoteKey | null {
  const [time, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const createdAt = new Date(time ?? "");
  return id && UUID.test(id) && !Number.isNaN(createdAt.getTime()) ? { createdAt, id } : null;
}

export const GET = listRoute(listNotesContract, async ({ actor, query, reply }) => {
  const after = query.cursor === undefined ? null : keyOf(query.cursor);
  if (query.cursor !== undefined && !after) {
    return apiError(400, "The cursor is not one that this API gave.", "invalid_cursor");
  }
  const { notes, next } = await notePage(actor, query.limit, after);
  return reply(200, { items: notes.map(view), ...(next && { next_cursor: cursorOf(next) }) });
});

export const POST = writeRoute(createNoteContract, async ({ actor, input, db, reply }) => {
  const result = await createNote(actor, input, db);
  if (result.ok) {
    return reply(201, view(result.note));
  }
  return reply(422, problem(422, result.errors[0]?.message ?? "", "invalid_note"));
});
