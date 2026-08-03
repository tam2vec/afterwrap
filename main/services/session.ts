// Gift Studio session orchestration. AI proposes strategies/candidates; the
// deterministic engine scores them; feedback, afterlife, and regret are all
// computed here. Never lets an AI error strand the flow — falls back to
// deterministic output and reports it.

import type {
  AfterlifeAssumptions,
  AfterlifeComparison,
  Candidate,
  FeedbackEntry,
  FeedbackVerdict,
  GenerateResult,
  GiftPlan,
  PersonDoc,
  RegretTest,
  RejectionReason,
  SavedIdea,
  Session,
} from "./types.js";
import { daysUntil, scoreCandidate, type ScoreContext } from "./scoring/engine.js";
import { compareAfterlife, DEFAULT_ASSUMPTIONS } from "./scoring/afterlife.js";
import { runRegretTest } from "./scoring/regret.js";
import { generateCandidates, generateStrategies } from "./ai.js";
import * as store from "./storage.js";

const DAY_MS = 86_400_000;

function confirmedClues(doc: PersonDoc) {
  return doc.clues.filter((c) => c.status === "confirmed" || c.status === "edited");
}

// Signature version — bump when the set of hashed inputs changes so sessions
// stamped by an older formula are treated as "not comparable" (re-stamped lazily
// on read) instead of falsely flagging stale.
const SIG_VERSION = "v3";

// Signature of the inputs that actually drive recommendations — profile, budget,
// city/region, the occasion's type + date, and confirmed clues. Purely visual/
// display edits (name, relationship, occasion age/label) are excluded, so they
// never trigger a stale-recommendations prompt.
function computeInputSignature(doc: PersonDoc): string {
  const payload = JSON.stringify({
    budget: doc.profile.budget.total,
    region: doc.recipient.region,
    city: doc.recipient.deliveryLocation ?? "",
    dispositions: doc.profile.dispositions,
    taste: doc.profile.taste,
    world: doc.profile.world,
    relationshipContext: doc.profile.relationshipContext,
    // Occasion type + date drive urgency, timing vetoes, and delivery windows —
    // changing them should flag recommendations stale. Age/label are display-only.
    occasions: doc.occasions.map((o) => `${o.type}:${o.date}`).sort(),
    clues: confirmedClues(doc)
      .map((c) => `${c.id}:${c.category}:${c.meaning}`)
      .sort(),
  });
  let hash = 5381;
  for (let i = 0; i < payload.length; i++) hash = (hash * 33) ^ payload.charCodeAt(i);
  return `${SIG_VERSION}:${(hash >>> 0).toString(36)}`;
}

export function buildContext(doc: PersonDoc, occasionId?: string, now = Date.now()): ScoreContext {
  let occ = occasionId ? doc.occasions.find((o) => o.id === occasionId) : undefined;
  if (!occ) {
    occ = [...doc.occasions]
      .filter((o) => new Date(o.date).getTime() >= now - DAY_MS)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
  }
  return {
    profile: doc.profile,
    confirmedClues: confirmedClues(doc),
    daysUntilOccasion: occ ? daysUntil(occ.date, now) : null,
    budgetRemaining: doc.profile.budget.total - doc.profile.budget.allocated,
    relationship: doc.recipient.relationship,
    region: doc.recipient.region,
    deliveryLocation: doc.recipient.deliveryLocation,
    now,
  };
}

export function scoreAll(candidates: Candidate[], ctx: ScoreContext): Candidate[] {
  return candidates.map((c) => ({ ...c, score: scoreCandidate(c, ctx) }));
}

async function requirePerson(personId: string): Promise<PersonDoc> {
  const doc = await store.getPerson(personId);
  if (!doc) throw new Error(`Recipient ${personId} not found`);
  return doc;
}

export async function createSession(personId: string, occasionId?: string): Promise<Session> {
  await requirePerson(personId);
  const session: Session = {
    id: crypto.randomUUID(),
    personId,
    occasionId,
    createdAt: new Date().toISOString(),
    strategies: [],
    candidates: [],
    feedback: [],
    compareIds: [],
    aiGenerated: false,
  };
  await store.saveSession(session);
  return session;
}

/** Return the latest session for a person, creating one if none exists. */
export async function getOrCreateSession(personId: string, occasionId?: string): Promise<Session> {
  const existing = await store.latestSessionForPerson(personId);
  if (existing) return existing;
  return createSession(personId, occasionId);
}

export async function generateSessionStrategies(sessionId: string, useAI: boolean): Promise<GenerateResult> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const doc = await requirePerson(session.personId);
  const res = await generateStrategies({ sessionId, person: doc, clues: doc.clues, useAI });
  session.strategies = res.data ?? [];
  session.aiGenerated = !res.usedFallback;
  session.inputSignature = computeInputSignature(doc);
  await store.saveSession(session);
  return { session, blocked: res.blocked, usedFallback: res.usedFallback, fromCache: res.fromCache };
}

export async function generateSessionCandidates(sessionId: string, useAI: boolean): Promise<GenerateResult> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const doc = await requirePerson(session.personId);
  if (session.strategies.length === 0) {
    const stratRes = await generateStrategies({ sessionId, person: doc, clues: doc.clues, useAI });
    session.strategies = stratRes.data ?? [];
  }
  const res = await generateCandidates({
    sessionId,
    person: doc,
    clues: doc.clues,
    strategies: session.strategies,
    useAI,
  });
  const ctx = buildContext(doc, session.occasionId);
  session.candidates = scoreAll(res.data ?? [], ctx);
  session.aiGenerated = !res.usedFallback;
  session.inputSignature = computeInputSignature(doc);
  await store.saveSession(session);
  return { session, blocked: res.blocked, usedFallback: res.usedFallback, fromCache: res.fromCache };
}

/**
 * Recompute deterministic scores for all candidates (no AI, no credits). This
 * refreshes everything the engine derives from current inputs — merchant search
 * links (with the current city), urgency/Order-soon, budget and timing vetoes —
 * and re-stamps the input signature so the "recommendations changed" notice
 * clears. Use this to bring a session up to date without spending credits.
 */
export async function rescoreSession(sessionId: string): Promise<Session> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const doc = await requirePerson(session.personId);
  const ctx = buildContext(doc, session.occasionId);
  session.candidates = scoreAll(session.candidates, ctx);
  session.inputSignature = computeInputSignature(doc);
  await store.saveSession(session);
  return session;
}

const LEARNED: Record<RejectionReason, string> = {
  "already-owns": "Noted — they already own it. Prioritising fresher ideas.",
  "too-generic": "Understood — pushing towards more specific, personal ideas.",
  "wrong-style": "Got it — steering away from that style.",
  "wrong-version": "Noted — the concept is fine, the version isn't.",
  "too-expensive": "Understood — tightening to lower price ranges.",
  "too-cheap": "Noted — leaning towards more substantial gifts.",
  "creates-clutter": "Understood — avoiding gifts that add clutter, prioritising experiences.",
  "too-much-maintenance": "Noted — avoiding high-maintenance gifts.",
  "too-intimate": "Understood — keeping suggestions less intimate.",
  "not-personal-enough": "Got it — raising the bar on personal meaning.",
  "difficult-to-deliver": "Noted — favouring things that arrive easily in time.",
  "bad-timing": "Understood — accounting for timing.",
  "prefer-choosing-themselves": "Noted — avoiding categories they'd rather pick themselves.",
  "good-category-wrong-execution": "Got it — keeping the category, rethinking the execution.",
  other: "Noted your feedback.",
};

export async function addFeedback(
  sessionId: string,
  candidateId: string,
  verdict: FeedbackVerdict,
  reason?: RejectionReason,
  note?: string,
): Promise<{ session: Session; entry: FeedbackEntry }> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const learned = reason ? LEARNED[reason] : undefined;
  const entry: FeedbackEntry = {
    candidateId,
    verdict,
    reason,
    note,
    learned,
    at: new Date().toISOString(),
  };
  session.feedback = [entry, ...session.feedback.filter((f) => f.candidateId !== candidateId || f.verdict !== verdict)];
  if (verdict === "compare") {
    if (!session.compareIds.includes(candidateId) && session.compareIds.length < 4) {
      session.compareIds.push(candidateId);
    }
  }
  await store.saveSession(session);
  if (verdict === "save") await persistSavedIdea(session, candidateId);
  return { session, entry };
}

/** Let the user correct what the system inferred from their feedback. */
export async function correctLearning(sessionId: string, candidateId: string, learned: string): Promise<Session> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  session.feedback = session.feedback.map((f) => (f.candidateId === candidateId ? { ...f, learned } : f));
  await store.saveSession(session);
  return session;
}

export async function setCompare(sessionId: string, candidateIds: string[]): Promise<Session> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  session.compareIds = candidateIds.slice(0, 4);
  await store.saveSession(session);
  return session;
}

export async function computeAfterlife(
  sessionId: string,
  assumptions?: AfterlifeAssumptions,
): Promise<AfterlifeComparison> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const doc = await requirePerson(session.personId);
  const ids = session.compareIds.length ? session.compareIds : session.candidates.slice(0, 4).map((c) => c.id);
  const candidates = session.candidates.filter((c) => ids.includes(c.id));
  const asm = assumptions ?? session.afterlifeAssumptions ?? DEFAULT_ASSUMPTIONS;
  if (assumptions) {
    session.afterlifeAssumptions = assumptions;
    await store.saveSession(session);
  }
  const budgetRemaining = doc.profile.budget.total - doc.profile.budget.allocated;
  return compareAfterlife(candidates, doc.profile, asm, budgetRemaining);
}

export async function computeRegret(sessionId: string, candidateId: string): Promise<RegretTest> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const doc = await requirePerson(session.personId);
  const candidate = session.candidates.find((c) => c.id === candidateId);
  if (!candidate) throw new Error(`Candidate ${candidateId} not found`);
  return runRegretTest(candidate, buildContext(doc, session.occasionId));
}

/** Persistent "Would they be into…?" composer: score a free-text idea. */
export async function analyzeIdea(personId: string, text: string): Promise<{ candidate: Candidate }> {
  const doc = await requirePerson(personId);
  const ctx = buildContext(doc);
  const remaining = ctx.budgetRemaining;
  const candidate: Candidate = {
    id: crypto.randomUUID(),
    sessionId: "adhoc",
    concept: text.trim(),
    category: "Idea",
    attributes: {
      form: "object",
      likelyUse: 0.5,
      personalMeaningPotential: 0.5,
      noveltyForRecipient: 0.6,
      clutterFootprint: 0.4,
      maintenanceLoad: 0.3,
      schedulingLoad: 0.1,
      skillRequired: 0.2,
      spaceRequired: 0.3,
      intimacyLevel: 0.4,
      displayability: 0.4,
      longevity: 0.5,
      memoryDurability: 0.4,
      requiresSize: false,
      requiresCompat: false,
      estimatedCostMin: Math.round(remaining * 0.3) || 500,
      estimatedCostMax: remaining || 2000,
      deliveryDays: 5,
    },
    supportingClueIds: [],
    contradictingClueIds: [],
    whyWorks: "Quick read against what you know so far.",
    whyFails: "This is a rough check — add clues to sharpen it.",
    personalisationIdea: "—",
    verificationQuestion: "What makes you think of this for them?",
    searchTerms: [text.trim()],
    giftReceiptAdvice: "—",
  };
  candidate.score = scoreCandidate(candidate, ctx);
  return { candidate };
}

export async function getSession(sessionId: string): Promise<Session | null> {
  const session = await store.getSession(sessionId);
  if (!session) return null;
  // Staleness only matters once there is generated content to be out of date.
  const hasContent = session.strategies.length > 0 || session.candidates.length > 0;
  if (!hasContent) return session;
  const doc = await store.getPerson(session.personId);
  if (!doc) return session;
  const current = computeInputSignature(doc);
  const sig = session.inputSignature;
  if (sig && sig.startsWith(`${SIG_VERSION}:`)) {
    // Same signature version → a direct comparison is meaningful.
    session.stale = current !== sig;
  } else {
    // Session predates the current signature version (or has none). Adopt the
    // current signature as its baseline WITHOUT re-scoring — so old sessions
    // never falsely nag on first open, and their stored scores/vetoes are left
    // exactly as they were. (Search links stay correct because the UI rebuilds
    // them from the current city; the explicit Refresh button re-scores.)
    session.inputSignature = current;
    await store.saveSession(session);
    session.stale = false;
  }
  return session;
}

/** Persist a bookmarked candidate to the cross-session Saved Ideas library. */
async function persistSavedIdea(session: Session, candidateId: string): Promise<void> {
  const candidate = session.candidates.find((c) => c.id === candidateId);
  if (!candidate) return;
  const doc = await store.getPerson(session.personId);
  if (!doc) return;
  const idea: SavedIdea = {
    id: `${session.id}:${candidateId}`,
    personId: session.personId,
    recipientName: doc.recipient.name,
    sessionId: session.id,
    candidateId,
    concept: candidate.concept,
    whyFits: candidate.whyWorks,
    estimatedCostMin: candidate.attributes.estimatedCostMin,
    estimatedCostMax: candidate.attributes.estimatedCostMax,
    currency: doc.recipient.currency,
    fit: candidate.score?.fit,
    confidence: candidate.score?.confidence,
    savedAt: new Date().toISOString(),
  };
  await store.upsertSavedIdea(idea);
}

/** Finalize the current bundle into the Gift History log. */
export async function finalizePlan(
  sessionId: string,
  input: {
    winnerConcept: string;
    winnerReason: string;
    addOns: { concept: string; cost: number; merchantUrl?: string }[];
    total: number;
    merchantUrl?: string;
  },
): Promise<GiftPlan> {
  const session = await store.getSession(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  const doc = await requirePerson(session.personId);
  const occ = session.occasionId ? doc.occasions.find((o) => o.id === session.occasionId) : undefined;
  const plan: GiftPlan = {
    id: `plan:${sessionId}`, // one canonical plan per session — re-finalizing updates it
    personId: session.personId,
    recipientName: doc.recipient.name,
    sessionId,
    occasionLabel: occ?.label ?? occ?.type,
    winnerConcept: input.winnerConcept,
    winnerReason: input.winnerReason,
    addOns: input.addOns,
    total: input.total,
    currency: doc.recipient.currency,
    merchantUrl: input.merchantUrl,
    finalizedAt: new Date().toISOString(),
  };
  await store.saveGiftPlan(plan);
  return plan;
}
