// People service: recipient + profile + occasions CRUD. Clues live in clues.ts.

import type {
  Occasion,
  OccasionReadiness,
  PeopleIndexEntry,
  PersonDoc,
  PersonWithReadiness,
  Profile,
  Recipient,
} from "./types.js";
import { computeReadiness } from "./scoring/engine.js";
import * as store from "./storage.js";

export function defaultProfile(): Profile {
  return {
    budget: { total: 0, mode: "one-big", itemCount: 1, allocated: 0, giftReceiptPref: "neutral" },
    dispositions: {
      practicalSentimental: 50,
      objectExperience: 50,
      showcasePrivate: 50,
      handmadeOpenness: 50,
      surprisePref: 50,
      luxuryComfort: 50,
      clutterTolerance: 50,
      maintenanceTolerance: 50,
      schedulingFlexibility: 50,
    },
    taste: { colours: [], materials: [], styles: [], sizes: [] },
    world: {
      hobbies: [],
      mediaFandoms: [],
      newInterests: [],
      lifeChanges: [],
      frequentObjects: [],
      wornOutObjects: [],
      wouldEnjoyWontBuy: [],
    },
    relationshipContext: { insideJokes: [], sharedMemories: [], antiGifts: [], alreadyOwned: [] },
  };
}

export interface CreatePersonInput {
  name: string;
  partnerName?: string;
  relationship: string;
  region: string;
  currency: string;
  deliveryLocation?: string;
  contactRef?: string;
  occasion?: { type: Occasion["type"]; date: string; label?: string; ageTurning?: number };
  budgetTotal?: number;
}

export async function createPerson(input: CreatePersonInput): Promise<PersonDoc> {
  const id = crypto.randomUUID();
  const recipient: Recipient = {
    id,
    name: input.name.trim() || "New recipient",
    partnerName: input.partnerName?.trim() || undefined,
    relationship: input.relationship || "friend",
    region: input.region,
    currency: input.currency,
    deliveryLocation: input.deliveryLocation,
    contactRef: input.contactRef,
    createdAt: new Date().toISOString(),
  };
  const profile = defaultProfile();
  if (typeof input.budgetTotal === "number") profile.budget.total = input.budgetTotal;
  const occasions: Occasion[] = input.occasion
    ? [
        {
          id: crypto.randomUUID(),
          personId: id,
          type: input.occasion.type,
          label: input.occasion.label,
          date: input.occasion.date,
          ageTurning: input.occasion.ageTurning,
          source: "user",
          savedCandidateIds: [],
        },
      ]
    : [];
  const doc: PersonDoc = { recipient, profile, occasions, clues: [] };
  await store.savePerson(doc);
  await store.setPrefs({ activeRecipientId: id });
  return doc;
}

export async function listPeople(): Promise<PeopleIndexEntry[]> {
  return store.listPeople();
}

export async function getPerson(id: string): Promise<PersonWithReadiness | null> {
  const doc = await store.getPerson(id);
  if (!doc) return null;
  const confirmedCount = doc.clues.filter((c) => c.status === "confirmed" || c.status === "edited").length;
  const readiness: Record<string, OccasionReadiness> = {};
  for (const o of doc.occasions) readiness[o.id] = computeReadiness(o, confirmedCount);
  return { ...doc, readiness };
}

export async function updateRecipient(id: string, patch: Partial<Recipient>): Promise<PersonDoc> {
  const doc = await store.getPerson(id);
  if (!doc) throw new Error(`Recipient ${id} not found`);
  doc.recipient = { ...doc.recipient, ...patch, id: doc.recipient.id };
  await store.savePerson(doc);
  return doc;
}

export async function updateProfile(id: string, patch: Partial<Profile>): Promise<PersonDoc> {
  const doc = await store.getPerson(id);
  if (!doc) throw new Error(`Recipient ${id} not found`);
  doc.profile = {
    ...doc.profile,
    ...patch,
    budget: { ...doc.profile.budget, ...(patch.budget ?? {}) },
    dispositions: { ...doc.profile.dispositions, ...(patch.dispositions ?? {}) },
    taste: { ...doc.profile.taste, ...(patch.taste ?? {}) },
    world: { ...doc.profile.world, ...(patch.world ?? {}) },
    relationshipContext: { ...doc.profile.relationshipContext, ...(patch.relationshipContext ?? {}) },
  };
  await store.savePerson(doc);
  return doc;
}

export async function upsertOccasion(id: string, occasion: Partial<Occasion> & { date: string; type: Occasion["type"] }): Promise<PersonDoc> {
  const doc = await store.getPerson(id);
  if (!doc) throw new Error(`Recipient ${id} not found`);
  if (occasion.id) {
    doc.occasions = doc.occasions.map((o) => (o.id === occasion.id ? { ...o, ...occasion } as Occasion : o));
  } else {
    doc.occasions.push({
      id: crypto.randomUUID(),
      personId: id,
      type: occasion.type,
      label: occasion.label,
      date: occasion.date,
      ageTurning: occasion.ageTurning,
      source: occasion.source ?? "user",
      savedCandidateIds: [],
    });
  }
  await store.savePerson(doc);
  return doc;
}

export async function deletePerson(id: string): Promise<void> {
  await store.deletePerson(id);
  const prefs = await store.getPrefs();
  if (prefs.activeRecipientId === id) await store.setPrefs({ activeRecipientId: null });
}
