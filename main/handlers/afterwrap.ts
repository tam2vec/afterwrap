// Afterwrap IPC handlers. Thin boundary: validate inputs, delegate to services,
// return a uniform { ok, data } | { ok, error } envelope so the renderer maps
// cleanly to loading / empty / error states.

import { ipcMain, logger } from "@glaze/core/backend";

import type {
  AfterlifeAssumptions,
  Clue,
  ClueStatus,
  FeedbackVerdict,
  IpcResult,
  Occasion,
  Prefs,
  Profile,
  Recipient,
  RejectionReason,
} from "../services/types.js";
import * as people from "../services/people.js";
import * as clues from "../services/clues.js";
import * as session from "../services/session.js";
import * as demo from "../services/demo.js";
import * as store from "../services/storage.js";
import { classifyClue } from "../services/ai.js";

function handle<P, T>(channel: string, fn: (payload: P) => Promise<T>): void {
  ipcMain.handle(channel, async (_event, payload: unknown): Promise<IpcResult<T>> => {
    try {
      return { ok: true, data: await fn((payload ?? {}) as P) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("afterwrap", `${channel} failed`, { message });
      return { ok: false, error: message };
    }
  });
}

function str(value: unknown, name: string): string {
  if (typeof value !== "string" || value.length === 0) throw new Error(`Missing required "${name}"`);
  return value;
}

async function aiEnabled(): Promise<boolean> {
  return (await store.getPrefs()).aiEnabled;
}

export function registerAfterwrapHandlers(): void {
  // ── Prefs ──
  handle("prefs:get", async () => store.getPrefs());
  handle("prefs:set", async (p: Partial<Prefs>) => store.setPrefs(p ?? {}));

  // ── People ──
  handle("people:list", async () => people.listPeople());
  handle("people:get", async (p: { id: string }) => people.getPerson(str(p.id, "id")));
  handle("people:create", async (p: people.CreatePersonInput) => people.createPerson(p));
  handle("people:updateRecipient", async (p: { id: string; patch: Partial<Recipient> }) =>
    people.updateRecipient(str(p.id, "id"), p.patch ?? {}),
  );
  handle("people:updateProfile", async (p: { id: string; patch: Partial<Profile> }) =>
    people.updateProfile(str(p.id, "id"), p.patch ?? {}),
  );
  handle("people:upsertOccasion", async (p: { id: string; occasion: Partial<Occasion> & { date: string; type: Occasion["type"] } }) =>
    people.upsertOccasion(str(p.id, "id"), p.occasion),
  );
  handle("people:delete", async (p: { id: string }) => {
    await people.deletePerson(str(p.id, "id"));
    return { deleted: true };
  });

  // ── Clues ──
  handle("clues:list", async (p: { personId: string }) => clues.listClues(str(p.personId, "personId")));
  handle("clues:add", async (p: { personId: string; clue: Omit<Clue, "id" | "personId" | "createdAt" | "status"> & { status?: ClueStatus } }) =>
    clues.addClue(str(p.personId, "personId"), p.clue),
  );
  handle("clues:updateStatus", async (p: { personId: string; clueId: string; status: ClueStatus }) =>
    clues.updateClueStatus(str(p.personId, "personId"), str(p.clueId, "clueId"), p.status),
  );
  handle("clues:update", async (p: { personId: string; clueId: string; patch: Partial<Clue> }) =>
    clues.updateClue(str(p.personId, "personId"), str(p.clueId, "clueId"), p.patch ?? {}),
  );
  handle("clues:delete", async (p: { personId: string; clueId: string }) => {
    await clues.deleteClue(str(p.personId, "personId"), str(p.clueId, "clueId"));
    return { deleted: true };
  });
  handle("clues:classify", async (p: { text: string }) => classifyClue(str(p.text, "text"), await aiEnabled()));

  // ── Session / Gift Studio ──
  handle("session:getOrCreate", async (p: { personId: string; occasionId?: string }) =>
    session.getOrCreateSession(str(p.personId, "personId"), p.occasionId),
  );
  handle("session:get", async (p: { sessionId: string }) => session.getSession(str(p.sessionId, "sessionId")));
  handle("session:generateStrategies", async (p: { sessionId: string }) =>
    session.generateSessionStrategies(str(p.sessionId, "sessionId"), await aiEnabled()),
  );
  handle("session:generateCandidates", async (p: { sessionId: string }) =>
    session.generateSessionCandidates(str(p.sessionId, "sessionId"), await aiEnabled()),
  );
  handle("session:rescore", async (p: { sessionId: string }) => session.rescoreSession(str(p.sessionId, "sessionId")));
  handle("session:feedback", async (p: { sessionId: string; candidateId: string; verdict: FeedbackVerdict; reason?: RejectionReason; note?: string }) =>
    session.addFeedback(str(p.sessionId, "sessionId"), str(p.candidateId, "candidateId"), p.verdict, p.reason, p.note),
  );
  handle("session:correctLearning", async (p: { sessionId: string; candidateId: string; learned: string }) =>
    session.correctLearning(str(p.sessionId, "sessionId"), str(p.candidateId, "candidateId"), str(p.learned, "learned")),
  );
  handle("session:setCompare", async (p: { sessionId: string; candidateIds: string[] }) =>
    session.setCompare(str(p.sessionId, "sessionId"), Array.isArray(p.candidateIds) ? p.candidateIds : []),
  );
  handle("session:afterlife", async (p: { sessionId: string; assumptions?: AfterlifeAssumptions }) =>
    session.computeAfterlife(str(p.sessionId, "sessionId"), p.assumptions),
  );
  handle("session:regret", async (p: { sessionId: string; candidateId: string }) =>
    session.computeRegret(str(p.sessionId, "sessionId"), str(p.candidateId, "candidateId")),
  );
  handle("session:analyzeIdea", async (p: { personId: string; text: string }) =>
    session.analyzeIdea(str(p.personId, "personId"), str(p.text, "text")),
  );
  handle("session:finalizePlan", async (p: {
    sessionId: string;
    winnerConcept: string;
    winnerReason: string;
    addOns: { concept: string; cost: number; merchantUrl?: string }[];
    total: number;
    merchantUrl?: string;
  }) =>
    session.finalizePlan(str(p.sessionId, "sessionId"), {
      winnerConcept: str(p.winnerConcept, "winnerConcept"),
      winnerReason: p.winnerReason ?? "",
      addOns: Array.isArray(p.addOns) ? p.addOns : [],
      total: typeof p.total === "number" ? p.total : 0,
      merchantUrl: p.merchantUrl,
    }),
  );

  // ── Saved Ideas ──
  handle("saved:list", async () => store.listSavedIdeas());
  handle("saved:remove", async (p: { id: string }) => {
    await store.deleteSavedIdea(str(p.id, "id"));
    return { deleted: true };
  });

  // ── Gift History ──
  handle("history:list", async () => store.listGiftPlans());
  handle("history:remove", async (p: { id: string }) => {
    await store.deleteGiftPlan(str(p.id, "id"));
    return { deleted: true };
  });

  // ── Demo ──
  handle("demo:load", async () => demo.loadDemo());
  handle("demo:reset", async () => demo.resetDemo());

  logger.info("afterwrap", "✓ Afterwrap handlers registered");
}
