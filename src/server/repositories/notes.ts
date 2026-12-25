import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { type Database, insertedRow } from "../db/client";
import { type NewNote, type Note, notes } from "../db/schema";

export async function insertNote(db: Database, values: NewNote): Promise<Note> {
  return insertedRow(await db.insert(notes).values(values).returning());
}

export async function listNotes(
  db: Database,
  organizationId: string,
  limit: number,
): Promise<Note[]> {
  return await db
    .select()
    .from(notes)
    .where(eq(notes.organizationId, organizationId))
    .orderBy(desc(notes.createdAt))
    .limit(limit);
}

/** The position after which a page starts: the time and the id of the last note of the page before. */
export type NoteKey = { createdAt: Date; id: string };

/** One page of the notes of an organization, newest first, per ADR-0303. It asks for `size` rows after `after`. */
export async function pageNotes(
  db: Database,
  organizationId: string,
  size: number,
  after: NoteKey | null,
): Promise<Note[]> {
  // A Date holds milliseconds and the column holds microseconds. So the order and the key both cut the time to
  // milliseconds, and the id orders the notes of one millisecond.
  const time = sql`date_trunc('milliseconds', ${notes.createdAt})`;
  const org = eq(notes.organizationId, organizationId);
  return await db
    .select()
    .from(notes)
    .where(after ? and(org, sql`(${time}, ${notes.id}) < (${after.createdAt}, ${after.id})`) : org)
    .orderBy(desc(time), desc(notes.id))
    .limit(size);
}
