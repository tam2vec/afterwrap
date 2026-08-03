// Clue service. Clues only affect recommendations once confirmed/edited by the
// user — the app never acts on a pending or rejected clue.

import type { Clue, ClueStatus, PersonDoc } from "./types.js";
import * as store from "./storage.js";

function requirePerson(doc: PersonDoc | null, id: string): PersonDoc {
  if (!doc) throw new Error(`Recipient ${id} not found`);
  return doc;
}

export async function listClues(personId: string): Promise<Clue[]> {
  const doc = await store.getPerson(personId);
  return doc ? doc.clues : [];
}

export async function addClue(
  personId: string,
  input: Omit<Clue, "id" | "personId" | "createdAt" | "status"> & { status?: ClueStatus },
): Promise<Clue> {
  const doc = requirePerson(await store.getPerson(personId), personId);
  const clue: Clue = {
    ...input,
    id: crypto.randomUUID(),
    personId,
    status: input.status ?? "pending",
    createdAt: new Date().toISOString(),
  };
  doc.clues.push(clue);
  await store.savePerson(doc);
  return clue;
}

export async function updateClueStatus(
  personId: string,
  clueId: string,
  status: ClueStatus,
): Promise<Clue> {
  const doc = requirePerson(await store.getPerson(personId), personId);
  const clue = doc.clues.find((c) => c.id === clueId);
  if (!clue) throw new Error(`Clue ${clueId} not found`);
  clue.status = status;
  if (status === "confirmed" || status === "edited") clue.refreshedAt = new Date().toISOString();
  await store.savePerson(doc);
  return clue;
}

export async function updateClue(personId: string, clueId: string, patch: Partial<Clue>): Promise<Clue> {
  const doc = requirePerson(await store.getPerson(personId), personId);
  const idx = doc.clues.findIndex((c) => c.id === clueId);
  if (idx < 0) throw new Error(`Clue ${clueId} not found`);
  doc.clues[idx] = { ...doc.clues[idx], ...patch, id: clueId, personId, status: "edited", refreshedAt: new Date().toISOString() };
  await store.savePerson(doc);
  return doc.clues[idx];
}

export async function deleteClue(personId: string, clueId: string): Promise<void> {
  const doc = requirePerson(await store.getPerson(personId), personId);
  doc.clues = doc.clues.filter((c) => c.id !== clueId);
  await store.savePerson(doc);
}
