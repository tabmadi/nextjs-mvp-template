import { z } from "zod";
import {
  type Contract,
  errorBody,
  type ListContract,
  page,
  pageQuery,
  type WriteContract,
} from "./contract";

const note = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  created_at: z.iso.datetime(),
});

export const listNotesContract = {
  method: "get",
  path: "/api/notes",
  summary: "List the notes of the organization, newest first",
  query: pageQuery,
  responses: { 200: page(note), 400: errorBody },
} as const satisfies ListContract;

export const createNoteContract = {
  method: "post",
  path: "/api/notes",
  summary: "Create a note",
  body: z.strictObject({ title: z.string(), body: z.string() }),
  responses: { 201: note, 422: errorBody },
} as const satisfies WriteContract;

/** Every contract, for the OpenAPI document. */
export const contracts: (Contract | WriteContract | ListContract)[] = [
  listNotesContract,
  createNoteContract,
];
