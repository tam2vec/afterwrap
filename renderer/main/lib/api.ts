// Typed IPC client. Every backend call returns the { ok, data } | { ok, error }
// envelope; this unwraps it so React Query sees resolved data or a thrown error.
// Types are imported (type-only, erased at build) from the backend contract.

import type {
  AfterlifeAssumptions,
  AfterlifeComparison,
  Candidate,
  Clue,
  ClueClassification,
  ClueStatus,
  FeedbackEntry,
  FeedbackVerdict,
  GenerateResult,
  GiftPlan,
  IpcResult,
  Occasion,
  PeopleIndexEntry,
  PersonDoc,
  PersonWithReadiness,
  Prefs,
  Profile,
  Recipient,
  RegretTest,
  RejectionReason,
  SavedIdea,
  Session,
} from "@main/services/types";

type InvokeFn = <T>(channel: string, ...args: unknown[]) => Promise<T>;
type InvokeApi = { glaze?: { ipc?: { invoke?: InvokeFn } } };

function bridge(): InvokeFn {
  const api = (window as unknown as { glazeAPI?: InvokeApi }).glazeAPI;
  const invoke = api?.glaze?.ipc?.invoke;
  if (!invoke) throw new Error("Glaze IPC bridge is not ready yet");
  return invoke;
}

async function call<T>(channel: string, payload?: unknown): Promise<T> {
  const res = await bridge()<IpcResult<T>>(channel, payload);
  if (!res.ok) throw new Error(res.error);
  return res.data;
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

export const api = {
  prefs: {
    get: () => call<Prefs>("prefs:get"),
    set: (patch: Partial<Prefs>) => call<Prefs>("prefs:set", patch),
  },
  people: {
    list: () => call<PeopleIndexEntry[]>("people:list"),
    get: (id: string) => call<PersonWithReadiness | null>("people:get", { id }),
    create: (input: CreatePersonInput) => call<PersonDoc>("people:create", input),
    updateRecipient: (id: string, patch: Partial<Recipient>) =>
      call<PersonDoc>("people:updateRecipient", { id, patch }),
    updateProfile: (id: string, patch: Partial<Profile>) =>
      call<PersonDoc>("people:updateProfile", { id, patch }),
    upsertOccasion: (id: string, occasion: Partial<Occasion> & { date: string; type: Occasion["type"] }) =>
      call<PersonDoc>("people:upsertOccasion", { id, occasion }),
    delete: (id: string) => call<{ deleted: boolean }>("people:delete", { id }),
  },
  clues: {
    list: (personId: string) => call<Clue[]>("clues:list", { personId }),
    add: (personId: string, clue: Omit<Clue, "id" | "personId" | "createdAt" | "status"> & { status?: ClueStatus }) =>
      call<Clue>("clues:add", { personId, clue }),
    updateStatus: (personId: string, clueId: string, status: ClueStatus) =>
      call<Clue>("clues:updateStatus", { personId, clueId, status }),
    update: (personId: string, clueId: string, patch: Partial<Clue>) =>
      call<Clue>("clues:update", { personId, clueId, patch }),
    delete: (personId: string, clueId: string) => call<{ deleted: boolean }>("clues:delete", { personId, clueId }),
    classify: (text: string) => call<ClueClassification>("clues:classify", { text }),
  },
  session: {
    getOrCreate: (personId: string, occasionId?: string) =>
      call<Session>("session:getOrCreate", { personId, occasionId }),
    get: (sessionId: string) => call<Session | null>("session:get", { sessionId }),
    generateStrategies: (sessionId: string) => call<GenerateResult>("session:generateStrategies", { sessionId }),
    generateCandidates: (sessionId: string) => call<GenerateResult>("session:generateCandidates", { sessionId }),
    rescore: (sessionId: string) => call<Session>("session:rescore", { sessionId }),
    feedback: (sessionId: string, candidateId: string, verdict: FeedbackVerdict, reason?: RejectionReason, note?: string) =>
      call<{ session: Session; entry: FeedbackEntry }>("session:feedback", { sessionId, candidateId, verdict, reason, note }),
    correctLearning: (sessionId: string, candidateId: string, learned: string) =>
      call<Session>("session:correctLearning", { sessionId, candidateId, learned }),
    setCompare: (sessionId: string, candidateIds: string[]) =>
      call<Session>("session:setCompare", { sessionId, candidateIds }),
    afterlife: (sessionId: string, assumptions?: AfterlifeAssumptions) =>
      call<AfterlifeComparison>("session:afterlife", { sessionId, assumptions }),
    regret: (sessionId: string, candidateId: string) =>
      call<RegretTest>("session:regret", { sessionId, candidateId }),
    analyzeIdea: (personId: string, text: string) =>
      call<{ candidate: Candidate }>("session:analyzeIdea", { personId, text }),
    finalizePlan: (input: {
      sessionId: string;
      winnerConcept: string;
      winnerReason: string;
      addOns: { concept: string; cost: number; merchantUrl?: string }[];
      total: number;
      merchantUrl?: string;
    }) => call<GiftPlan>("session:finalizePlan", input),
  },
  saved: {
    list: () => call<SavedIdea[]>("saved:list"),
    remove: (id: string) => call<{ deleted: boolean }>("saved:remove", { id }),
  },
  history: {
    list: () => call<GiftPlan[]>("history:list"),
    remove: (id: string) => call<{ deleted: boolean }>("history:remove", { id }),
  },
  demo: {
    load: () => call<{ personId: string; sessionId: string }>("demo:load"),
    reset: () => call<{ personId: string; sessionId: string }>("demo:reset"),
  },
};

/** Open an explicit merchant-search link in the user's browser. */
export function openExternal(url: string): void {
  const shell = (window as unknown as { glazeAPI?: { shell?: { openExternal?: (u: string) => Promise<void> } } })
    .glazeAPI?.shell;
  void shell?.openExternal?.(url).catch(() => {});
}

export const queryKeys = {
  prefs: ["prefs"] as const,
  people: ["people"] as const,
  person: (id: string) => ["person", id] as const,
  clues: (personId: string) => ["clues", personId] as const,
  session: (sessionId: string) => ["session", sessionId] as const,
  saved: ["saved"] as const,
  history: ["history"] as const,
  afterlife: (sessionId: string) => ["afterlife", sessionId] as const,
  regret: (sessionId: string, candidateId: string) => ["regret", sessionId, candidateId] as const,
};
