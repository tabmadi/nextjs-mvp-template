import type { Note } from "@/server/db/schema";
import { readRoute, writeRoute } from "@/server/http/contract";
import { createNoteContract, listNotesContract } from "@/server/http/contracts";
import { problem } from "@/server/http/problem";
import { createNote, recentNotes } from "@/server/services/notes";

// The notes of the organization of the credential, per ADR-0303.

function view({ id, title, body, createdAt }: Note) {
  return { id, title, body, createdAt: createdAt.toISOString() };
}

export const GET = readRoute(listNotesContract, async ({ actor, reply }) =>
  reply(200, { data: (await recentNotes(actor)).map(view) }),
);

export const POST = writeRoute(createNoteContract, async ({ actor, input, db, reply }) => {
  const result = await createNote(actor, input, db);
  if (result.ok) {
    return reply(201, view(result.note));
  }
  return reply(422, problem(422, result.errors[0]?.message ?? "", "invalid_note"));
});
