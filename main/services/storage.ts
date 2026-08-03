// Two-tier local-first storage. Tier A: small prefs (settings.json). Tier B:
// structured JSON documents (people.json, sessions.json) plus an AI result cache
// (ai-cache.json). Everything lives under app.getPath("userData") — never in the
// repository. All app data survives AI being disabled or offline.

import fs from "node:fs/promises";
import path from "node:path";

import { app, logger } from "@glaze/core/backend";

import type { GiftPlan, PeopleIndexEntry, PersonDoc, Prefs, SavedIdea, Session } from "./types.js";

class JsonStore<T> {
  private cache: T | null = null;
  private filePath: string | null = null;

  constructor(
    private readonly filename: string,
    private readonly defaultValue: T,
  ) {}

  private async resolvePath(): Promise<string> {
    if (!this.filePath) {
      const dir = app.getPath("userData");
      await fs.mkdir(dir, { recursive: true });
      this.filePath = path.join(dir, this.filename);
    }
    return this.filePath;
  }

  async load(): Promise<T> {
    if (this.cache !== null) return this.cache;
    try {
      const raw = await fs.readFile(await this.resolvePath(), "utf-8");
      this.cache = JSON.parse(raw) as T;
    } catch {
      this.cache = structuredClone(this.defaultValue);
    }
    return this.cache;
  }

  async save(data: T): Promise<void> {
    this.cache = data;
    await fs.writeFile(await this.resolvePath(), JSON.stringify(data, null, 2), "utf-8");
  }
}

const DEFAULT_PREFS: Prefs = {
  onboardingComplete: false,
  activeRecipientId: null,
  aiEnabled: true,
  demoLoaded: false,
  region: null,
  currency: null,
};

const prefsStore = new JsonStore<Prefs>("settings.json", DEFAULT_PREFS);
const peopleStore = new JsonStore<Record<string, PersonDoc>>("people.json", {});
const sessionsStore = new JsonStore<Record<string, Session>>("sessions.json", {});
const aiCacheStore = new JsonStore<Record<string, unknown>>("ai-cache.json", {});
const savedStore = new JsonStore<Record<string, SavedIdea>>("saved.json", {});
const historyStore = new JsonStore<Record<string, GiftPlan>>("history.json", {});

// ── Prefs ─────────────────────────────────────────────────────────────────

export async function getPrefs(): Promise<Prefs> {
  return { ...(await prefsStore.load()) };
}

export async function setPrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const current = await prefsStore.load();
  const next = { ...current, ...patch };
  await prefsStore.save(next);
  return { ...next };
}

// ── People ──────────────────────────────────────────────────────────────

function indexEntry(doc: PersonDoc): PeopleIndexEntry {
  const upcoming = [...doc.occasions]
    .filter((o) => new Date(o.date).getTime() >= Date.now() - 86_400_000)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const next = upcoming[0];
  return {
    id: doc.recipient.id,
    name: doc.recipient.name,
    relationship: doc.recipient.relationship,
    nextOccasionDate: next?.date,
    nextOccasionType: next?.type,
    confirmedClueCount: doc.clues.filter((c) => c.status === "confirmed" || c.status === "edited").length,
    isDemo: doc.recipient.isDemo,
  };
}

export async function listPeople(): Promise<PeopleIndexEntry[]> {
  const all = await peopleStore.load();
  return Object.values(all)
    .map(indexEntry)
    .sort((a, b) => {
      const ad = a.nextOccasionDate ? new Date(a.nextOccasionDate).getTime() : Infinity;
      const bd = b.nextOccasionDate ? new Date(b.nextOccasionDate).getTime() : Infinity;
      return ad - bd;
    });
}

export async function getPerson(id: string): Promise<PersonDoc | null> {
  const all = await peopleStore.load();
  return all[id] ? structuredClone(all[id]) : null;
}

export async function savePerson(doc: PersonDoc): Promise<void> {
  const all = await peopleStore.load();
  all[doc.recipient.id] = doc;
  await peopleStore.save(all);
}

export async function deletePerson(id: string): Promise<void> {
  const all = await peopleStore.load();
  delete all[id];
  await peopleStore.save(all);
  const sessions = await sessionsStore.load();
  let changed = false;
  for (const [sid, s] of Object.entries(sessions)) {
    if (s.personId === id) {
      delete sessions[sid];
      changed = true;
    }
  }
  if (changed) await sessionsStore.save(sessions);

  const saved = await savedStore.load();
  let savedChanged = false;
  for (const [sid, s] of Object.entries(saved)) {
    if (s.personId === id) {
      delete saved[sid];
      savedChanged = true;
    }
  }
  if (savedChanged) await savedStore.save(saved);

  const history = await historyStore.load();
  let historyChanged = false;
  for (const [hid, h] of Object.entries(history)) {
    if (h.personId === id) {
      delete history[hid];
      historyChanged = true;
    }
  }
  if (historyChanged) await historyStore.save(history);
}

// ── Sessions ───────────────────────────────────────────────────────────

export async function getSession(id: string): Promise<Session | null> {
  const all = await sessionsStore.load();
  return all[id] ? structuredClone(all[id]) : null;
}

export async function saveSession(session: Session): Promise<void> {
  const all = await sessionsStore.load();
  all[session.id] = session;
  await sessionsStore.save(all);
}

export async function deleteSession(id: string): Promise<void> {
  const all = await sessionsStore.load();
  delete all[id];
  await sessionsStore.save(all);
}

export async function latestSessionForPerson(personId: string): Promise<Session | null> {
  const all = await sessionsStore.load();
  const list = Object.values(all)
    .filter((s) => s.personId === personId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return list[0] ? structuredClone(list[0]) : null;
}

// ── AI result cache (content-hash keyed; avoids re-spending credits) ───────

export async function getCached<T>(key: string): Promise<T | null> {
  const all = await aiCacheStore.load();
  return (all[key] as T) ?? null;
}

export async function setCached<T>(key: string, value: T): Promise<void> {
  const all = await aiCacheStore.load();
  all[key] = value;
  await aiCacheStore.save(all);
}

// ── Saved Ideas ────────────────────────────────────────────────────────────

export async function listSavedIdeas(): Promise<SavedIdea[]> {
  const all = await savedStore.load();
  return Object.values(all).sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());
}

export async function upsertSavedIdea(idea: SavedIdea): Promise<void> {
  const all = await savedStore.load();
  all[idea.id] = idea;
  await savedStore.save(all);
}

export async function deleteSavedIdea(id: string): Promise<void> {
  const all = await savedStore.load();
  delete all[id];
  await savedStore.save(all);
}

// ── Gift History ─────────────────────────────────────────────────────────────

export async function listGiftPlans(): Promise<GiftPlan[]> {
  const all = await historyStore.load();
  return Object.values(all).sort((a, b) => new Date(b.finalizedAt).getTime() - new Date(a.finalizedAt).getTime());
}

export async function saveGiftPlan(plan: GiftPlan): Promise<void> {
  const all = await historyStore.load();
  all[plan.id] = plan;
  await historyStore.save(all);
}

export async function deleteGiftPlan(id: string): Promise<void> {
  const all = await historyStore.load();
  delete all[id];
  await historyStore.save(all);
}

// ── Danger zone (Privacy Centre, Phase 4) ─────────────────────────────────

export async function deleteAllData(): Promise<void> {
  await peopleStore.save({});
  await sessionsStore.save({});
  await aiCacheStore.save({});
  await savedStore.save({});
  await historyStore.save({});
  await prefsStore.save(structuredClone(DEFAULT_PREFS));
  logger.info("storage", "All Afterwrap data cleared");
}
