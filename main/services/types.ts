// Afterwrap shared type contract — the single source of truth for entities and
// IPC DTOs. This file is PURE TYPES ONLY (no runtime code, no value imports) so
// the renderer can `import type` it via the `@main/*` alias: type-only imports
// are erased at build, so Vite never needs to resolve the path at runtime.
//
// Core principle: AI *interprets* (it emits structured attributes + narration);
// deterministic code *decides* (all scores/vetoes are computed from these).

// ── Enums (as string-literal unions; runtime label/metadata lives per-side) ──

export type ClueCategory =
  | "someday"
  | "spark"
  | "friction"
  | "nostalgia"
  | "identity"
  | "style"
  | "practical"
  | "anti-gift"
  | "existing"
  | "past-reaction";

export type ClueStatus = "pending" | "confirmed" | "edited" | "rejected";

export type ClueSource = "manual" | "interview" | "evidence" | "demo";

export type StrategyType =
  | "upgrade"
  | "enable"
  | "remember"
  | "complete"
  | "experience"
  | "replace"
  | "handmade"
  | "fandom"
  | "indulgence"
  | "bundle";

export type OccasionType =
  | "birthday"
  | "anniversary"
  | "wedding"
  | "graduation"
  | "housewarming"
  | "farewell"
  | "festival"
  | "custom";

export type OccasionSource = "user" | "contacts" | "calendar";

export type GiftForm = "experience" | "object" | "handmade" | "bundle" | "consumable";

export type BudgetMode = "one-big" | "bundle";

export type FeedbackVerdict = "accept" | "maybe" | "save" | "compare" | "reject" | "stop";

export type RejectionReason =
  | "already-owns"
  | "too-generic"
  | "wrong-style"
  | "wrong-version"
  | "too-expensive"
  | "too-cheap"
  | "creates-clutter"
  | "too-much-maintenance"
  | "too-intimate"
  | "not-personal-enough"
  | "difficult-to-deliver"
  | "bad-timing"
  | "prefer-choosing-themselves"
  | "good-category-wrong-execution"
  | "other";

export type VetoCode =
  | "already-owned"
  | "anti-gift"
  | "over-budget"
  | "cannot-arrive"
  | "unknown-size"
  | "unknown-compat"
  | "relationship-inappropriate"
  | "sensitive-inference"
  | "known-burden"
  | "contradicts-recent-clue";

// ── Recipient & Profile ─────────────────────────────────────────────────────

export interface Recipient {
  id: string;
  name: string;
  partnerName?: string; // for anniversaries/weddings — one shared gift for two people
  contactRef?: string;
  relationship: string;
  region: string; // ISO 3166 alpha-2, e.g. "IN", "US"
  currency: string; // ISO 4217, e.g. "INR", "USD"
  deliveryLocation?: string;
  createdAt: string; // ISO date
  isDemo?: boolean;
}

/** Bounded 0-100 spectra. Pole meanings documented per field. */
export interface ProfileDispositions {
  practicalSentimental: number; // 0 practical ↔ 100 sentimental
  objectExperience: number; // 0 object ↔ 100 experience
  showcasePrivate: number; // 0 showcase/display ↔ 100 privately meaningful
  handmadeOpenness: number; // 0 not open ↔ 100 loves handmade
  surprisePref: number; // 0 no surprises ↔ 100 loves surprise
  luxuryComfort: number; // 0 uncomfortable with luxury ↔ 100 loves luxury
  clutterTolerance: number; // 0 hates clutter ↔ 100 tolerant
  maintenanceTolerance: number; // 0 avoids upkeep ↔ 100 tolerant
  schedulingFlexibility: number; // 0 rigid schedule ↔ 100 flexible
}

export interface ProfileBudget {
  total: number;
  mode: BudgetMode;
  itemCount: number;
  allocated: number;
  plannedItem?: { name: string; cost: number };
  giftReceiptPref: "prefer" | "neutral" | "avoid";
}

export interface ProfileTaste {
  colours: string[];
  materials: string[];
  styles: string[];
  sizes: string[]; // explicit only, entered by the user
}

export interface ProfileWorld {
  hobbies: string[];
  mediaFandoms: string[];
  newInterests: string[];
  lifeChanges: string[];
  frequentObjects: string[];
  wornOutObjects: string[];
  wouldEnjoyWontBuy: string[];
}

export interface ProfileRelationshipContext {
  insideJokes: string[];
  sharedMemories: string[];
  antiGifts: string[];
  alreadyOwned: string[];
}

export interface Profile {
  budget: ProfileBudget;
  dispositions: ProfileDispositions;
  taste: ProfileTaste;
  world: ProfileWorld;
  relationshipContext: ProfileRelationshipContext;
}

// ── Occasion ────────────────────────────────────────────────────────────────

export interface Occasion {
  id: string;
  personId: string;
  type: OccasionType;
  label?: string;
  date: string; // ISO date
  ageTurning?: number; // optional — the age a birthday recipient is turning
  source: OccasionSource;
  savedCandidateIds: string[];
}

/** A natural-language clue classified by AI (or heuristic) — unconfirmed until
 *  the user approves it. */
export interface ClueClassification {
  category: ClueCategory;
  confidence: number; // 0-1
  understoodAs: string; // "We understood this as…" paraphrase
  usedFallback?: boolean;
  blocked?: AiBlockedState;
}

/** Derived, never stored. */
export interface OccasionReadiness {
  daysRemaining: number;
  readiness: "empty" | "forming" | "ready"; // recommendation readiness
  urgency: "relaxed" | "soon" | "urgent" | "passed";
  savedCount: number;
}

// ── Clue ────────────────────────────────────────────────────────────────────

export interface Clue {
  id: string;
  personId: string;
  meaning: string;
  category: ClueCategory;
  date?: string; // when the clue is dated (ISO)
  source: ClueSource;
  supportingExcerpt?: string;
  confidence: number; // 0-1
  altInterpretation?: string;
  status: ClueStatus;
  createdAt: string;
  refreshedAt?: string; // last confirmed-as-current
}

// ── Gift concepts: attributes (AI-emitted, deterministic-consumed) ──────────

/**
 * Structured signals for a gift concept. The AI emits these (or the demo
 * hardcodes them); the deterministic engine computes all scores/vetoes from
 * them + the profile + confirmed clues. Never contains a score.
 */
export interface CandidateAttributes {
  form: GiftForm;
  likelyUse: number; // 0-1 how much they'll actually use/engage over time
  personalMeaningPotential: number; // 0-1
  noveltyForRecipient: number; // 0-1 (1 = fresh, 0 = likely duplicate)
  clutterFootprint: number; // 0-1 physical footprint
  maintenanceLoad: number; // 0-1 ongoing upkeep
  schedulingLoad: number; // 0-1 requires planning/appointments
  skillRequired: number; // 0-1
  spaceRequired: number; // 0-1
  intimacyLevel: number; // 0-1 (higher = more intimate)
  displayability: number; // 0-1 (showcase potential)
  longevity: number; // 0-1 how long usefulness persists
  memoryDurability: number; // 0-1 how long the memory persists
  requiresSize: boolean;
  requiresCompat: boolean;
  estimatedCostMin: number;
  estimatedCostMax: number;
  deliveryDays: number; // days to obtain/prepare
  basedOnSensitiveInference?: boolean;
}

export interface Strategy {
  id: string;
  sessionId: string;
  type: StrategyType;
  title: string;
  whyFits: string;
  supportingClueIds: string[];
  confidence: number; // 0-1
  failureModes: string[];
  budgetRangeMin: number;
  budgetRangeMax: number;
  standoutVsBundle: string;
  giverFeeling: string;
  strongerIf: string; // what confirmed information would make this strategy stronger
}

export interface MerchantLink {
  label: string;
  url: string;
}

export interface Candidate {
  id: string;
  sessionId: string;
  strategyType?: StrategyType;
  concept: string; // a concrete, nameable gift title
  whatItIs?: string; // one line: what the giver actually buys or arranges
  category: string;
  attributes: CandidateAttributes;
  supportingClueIds: string[];
  contradictingClueIds: string[];
  whyWorks: string;
  whyFails: string;
  personalisationIdea: string;
  verificationQuestion: string;
  searchTerms: string[];
  giftReceiptAdvice: string;
  // Deterministic outputs (computed by the scoring engine, embedded for caching)
  score?: ScoreResult;
}

// ── Deterministic scoring output ────────────────────────────────────────────

export interface ScoreSubscores {
  evidence: number; // 0-1
  styleMatch: number;
  relevance: number;
  use: number;
  meaning: number;
  budgetLogistics: number;
  novelty: number;
  infoConfidence: number;
}

export interface Veto {
  code: VetoCode;
  label: string;
  hard: boolean;
}

/**
 * Presentability-vs-fulfillment timing model. Splits "can something meaningful
 * be presented on the day" from "does the full gift need to be completed by the
 * day". Only clearly-late physical/custom/shipped items hard-veto.
 */
export type TimingState = "ready" | "tight" | "voucher";

export interface TimingAssessment {
  state: TimingState;
  label: string; // short chip label ("Ready before the day", …)
  note?: string; // helpful one-liner (e.g. present as a booking/voucher now)
  estimate?: string; // "Estimated delivery/prep: 3–5 days" — only when useful
  hardVeto: boolean; // true only for clearly-late physical/custom/shipped items
  timeFit: number; // 0-1 scoring multiplier
}

export interface ScoreResult {
  fit: number; // 0-100
  confidence: number; // 0-100 (computed separately from fit)
  fitReason: string; // short plain-language explanation of the fit score
  confidenceReason: string; // short plain-language explanation of the confidence
  subscores: ScoreSubscores;
  vetoes: Veto[];
  budgetRemaining: number;
  withinBudget: boolean;
  arrivesInTime: boolean;
  timing?: TimingAssessment; // optional: sessions cached before this model lack it
  merchantLinks: MerchantLink[];
  urgency: OccasionReadiness["urgency"];
}

// ── Gift Afterlife (deterministic metrics) ──────────────────────────────────

export type AfterlifePointKey = "opening" | "twoWeeks" | "threeMonths" | "oneYear";

export interface AfterlifeMetrics {
  openingDelight: number; // 0-1
  useFrequency: number;
  memoryValue: number;
  personalMeaning: number;
  clutterRisk: number;
  maintenanceBurden: number;
  schedulingBurden: number;
  abandonmentRisk: number;
  duplicateRisk: number;
  relationshipFit: number;
  forecastConfidence: number;
}

export interface AfterlifeAssumptions {
  smallSpace: boolean;
  busySchedule: boolean;
  lovesDisplaying: boolean;
  budgetFlexible: boolean;
}

export interface AfterlifeForecast {
  candidateId: string;
  concept: string;
  points: Record<AfterlifePointKey, AfterlifeMetrics>;
  primaryRisk: string;
  afterlifeScore: number; // 0-100, deterministic aggregate at one year
  narration?: Record<AfterlifePointKey, string>; // optional AI layer
}

export interface AfterlifeComparison {
  assumptions: AfterlifeAssumptions;
  forecasts: AfterlifeForecast[];
  winnerId: string | null;
  winnerReasons: string[];
}

// ── Regret Test (deterministic checklist + optional AI narration) ───────────

export interface RegretChallenge {
  dimension: string;
  caseAgainst: string;
  severity: "low" | "medium" | "high";
}

export interface RegretTest {
  candidateId: string;
  concept: string;
  challenges: RegretChallenge[];
  caseFor: string[];
  verdict: "clear" | "proceed-with-care" | "reconsider";
}

// ── Bundle ──────────────────────────────────────────────────────────────────

export interface BundleItem {
  candidateId?: string;
  label: string;
  cost: number;
  locked: boolean;
}

export interface Bundle {
  id: string;
  sessionId: string;
  pattern: "one-standout" | "several-small" | "main-plus-layer" | "experience-plus-reveal" | "handmade-plus-purchased";
  items: BundleItem[];
  total: number;
  remaining: number;
}

// ── Feedback & learning ─────────────────────────────────────────────────────

export interface FeedbackEntry {
  candidateId: string;
  verdict: FeedbackVerdict;
  reason?: RejectionReason;
  note?: string;
  learned?: string; // human-readable "what the system learned"
  at: string;
}

// ── Session (a Gift Studio working session) ─────────────────────────────────

export interface Session {
  id: string;
  personId: string;
  occasionId?: string;
  createdAt: string;
  strategies: Strategy[];
  candidates: Candidate[];
  feedback: FeedbackEntry[];
  compareIds: string[]; // candidates queued for Afterlife comparison (≤4)
  afterlifeAssumptions?: AfterlifeAssumptions;
  aiGenerated: boolean; // false when produced by deterministic fallback
  inputSignature?: string; // hash of the recommendation inputs at last generation
  stale?: boolean; // transient (computed on read): inputs changed since last generation
}

// ── Saved Ideas (a bookmarked candidate, persisted across sessions) ───────────

export interface SavedIdea {
  id: string; // deterministic: `${sessionId}:${candidateId}`
  personId: string;
  recipientName: string;
  sessionId: string;
  candidateId: string;
  concept: string;
  whyFits: string; // one-line why it fits
  estimatedCostMin: number;
  estimatedCostMax: number;
  currency: string;
  fit?: number;
  confidence?: number;
  savedAt: string; // ISO date
}

// ── Gift History (a finalized gift plan) ──────────────────────────────────────

export interface GiftPlanItem {
  concept: string;
  cost: number;
  merchantUrl?: string; // per-item Google search link (built with the recipient's city at finalize time)
}

export interface GiftPlan {
  id: string;
  personId: string;
  recipientName: string;
  sessionId: string;
  occasionLabel?: string;
  winnerConcept: string;
  winnerReason: string; // short "why it won"
  addOns: GiftPlanItem[];
  total: number;
  currency: string;
  merchantUrl?: string; // winner's Google search link
  finalizedAt: string; // ISO date
}

// ── Person aggregate (persisted document) ───────────────────────────────────

export interface PersonDoc {
  recipient: Recipient;
  profile: Profile;
  occasions: Occasion[];
  clues: Clue[];
}

export interface PeopleIndexEntry {
  id: string;
  name: string;
  relationship: string;
  nextOccasionDate?: string;
  nextOccasionType?: OccasionType;
  confirmedClueCount: number;
  isDemo?: boolean;
}

// ── AI availability / credit signalling ─────────────────────────────────────

export type AiBlockedState =
  | "needs-consent"
  | "signed-out"
  | "needs-subscription"
  | "insufficient-credits"
  | "daily-limit-reached"
  | "host-unavailable"
  | "disabled";

export interface AiResult<T> {
  ok: boolean;
  data?: T;
  blocked?: AiBlockedState;
  fromCache?: boolean;
  usedFallback?: boolean; // deterministic fallback was used (no credits spent)
}

export interface GenerateResult {
  session: Session;
  blocked?: AiBlockedState;
  usedFallback?: boolean;
  fromCache?: boolean;
}

// ── App preferences (Tier A) ──────────────────────────────────────────────

export interface Prefs {
  onboardingComplete: boolean;
  activeRecipientId: string | null;
  aiEnabled: boolean;
  demoLoaded: boolean;
  region: string | null;
  currency: string | null;
}

export interface PersonWithReadiness extends PersonDoc {
  readiness: Record<string, OccasionReadiness>;
}

// ── IPC envelope ────────────────────────────────────────────────────────────

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };
