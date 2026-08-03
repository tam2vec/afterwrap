// Pure, SDK-free helpers for the AI layer: output NORMALIZATION (defense in
// depth so malformed AI output can never crash render/scoring) and the
// deterministic, PERSONALISED fallbacks used when AI is unavailable, blocked, or
// returns unusable output. These never reference demo (Maya) data and derive
// everything from the given recipient's profile + confirmed clues. Kept free of
// @glaze/core imports so it is unit-testable without the Glaze runtime.

import type {
  Candidate,
  CandidateAttributes,
  Clue,
  ClueCategory,
  PersonDoc,
  Strategy,
  StrategyType,
} from "./types.js";

export const STRATEGY_TYPES: StrategyType[] = [
  "upgrade",
  "enable",
  "remember",
  "complete",
  "experience",
  "replace",
  "handmade",
  "fandom",
  "indulgence",
  "bundle",
];

// The "mechanism" is the REASON a gift works, not its label. Two strategies that
// share a mechanism are variations of one idea however differently worded, so the
// similarity check collapses them.
const MECHANISM: Record<StrategyType, string> = {
  upgrade: "upgrade-frequent", // upgrade something used often
  replace: "remove-friction", // fix a recurring hassle
  complete: "arrange-anti-gift", // arrange / complete something for them
  enable: "enable-curiosity", // enable a curiosity or new chapter
  fandom: "enable-curiosity",
  experience: "shared-time", // create meaningful shared time
  remember: "preserve-memory", // preserve a memory or inside joke
  handmade: "preserve-memory",
  indulgence: "permission-indulge", // give permission to indulge
  bundle: "bundle",
};

export function mechanismOf(type: StrategyType): string {
  return MECHANISM[type] ?? type;
}

// Mechanisms that amount to "buy a thing for one of their interests". More than
// one of these on the SAME clue set is the "buy something for their main
// interest" repetition the product must never surface.
const ACQUISITIVE = new Set<StrategyType>(["upgrade", "enable", "fandom", "indulgence"]);

/**
 * Similarity check run before strategies are shown. Drops a strategy when a
 * stronger one already covers the same underlying action (mechanism) AND the same
 * clue combination, and prevents multiple acquisitive strategies built on the
 * same clues. Keeps the higher-confidence strategy of each kind. Pure so it can
 * be unit-tested and reused across the AI and fallback paths.
 */
export function dedupeStrategies<
  T extends { type: StrategyType; supportingClueIds: string[]; confidence: number },
>(list: T[]): T[] {
  const sorted = [...list].sort((a, b) => b.confidence - a.confidence);
  const kept: T[] = [];
  const sigs = new Set<string>();
  const acquisitiveClueSets = new Set<string>();
  for (const s of sorted) {
    const clueKey = [...s.supportingClueIds].sort().join(",");
    const sig = `${mechanismOf(s.type)}|${clueKey}`;
    if (sigs.has(sig)) continue; // same mechanism + same clue combination
    if (ACQUISITIVE.has(s.type) && clueKey && acquisitiveClueSets.has(clueKey)) continue; // another "buy for these clues"
    sigs.add(sig);
    if (ACQUISITIVE.has(s.type) && clueKey) acquisitiveClueSets.add(clueKey);
    kept.push(s);
  }
  return kept;
}

export function confirmed(clues: Clue[]): Clue[] {
  return clues.filter((c) => c.status === "confirmed" || c.status === "edited");
}

export function validClueIds(ids: unknown, clues: Clue[]): string[] {
  const known = new Set(confirmed(clues).map((c) => c.id));
  const arr = Array.isArray(ids) ? ids : typeof ids === "string" ? [ids] : [];
  return arr.filter((id): id is string => typeof id === "string" && known.has(id));
}

// ── Primitive coercers ─────────────────────────────────────────────────────

const FORMS = ["experience", "object", "handmade", "bundle", "consumable"] as const;

export function num(v: unknown, def: number, min = 0, max = 1): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : def;
  return Math.max(min, Math.min(max, n));
}

function nonNeg(v: unknown, def: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : def;
  return Math.max(0, n);
}

function str(v: unknown, def: string): string {
  return typeof v === "string" && v.trim().length > 0 ? v : def;
}

function strArr(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  return arr.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
}

// ── Normalization (every field guaranteed present, finite, in range) ─────────

export function normalizeAttributes(raw: Partial<CandidateAttributes> | undefined): CandidateAttributes {
  const a = raw ?? {};
  const form = typeof a.form === "string" && (FORMS as readonly string[]).includes(a.form) ? a.form : "object";
  const min = nonNeg(a.estimatedCostMin, 0);
  const max = Math.max(min, nonNeg(a.estimatedCostMax, min));
  return {
    form: form as CandidateAttributes["form"],
    likelyUse: num(a.likelyUse, 0.5),
    personalMeaningPotential: num(a.personalMeaningPotential, 0.5),
    noveltyForRecipient: num(a.noveltyForRecipient, 0.5),
    clutterFootprint: num(a.clutterFootprint, 0.4),
    maintenanceLoad: num(a.maintenanceLoad, 0.3),
    schedulingLoad: num(a.schedulingLoad, 0.1),
    skillRequired: num(a.skillRequired, 0.2),
    spaceRequired: num(a.spaceRequired, 0.3),
    intimacyLevel: num(a.intimacyLevel, 0.4),
    displayability: num(a.displayability, 0.4),
    longevity: num(a.longevity, 0.5),
    memoryDurability: num(a.memoryDurability, 0.4),
    requiresSize: !!a.requiresSize,
    requiresCompat: !!a.requiresCompat,
    estimatedCostMin: Math.round(min),
    estimatedCostMax: Math.round(max),
    deliveryDays: Math.round(nonNeg(a.deliveryDays, 5)),
    basedOnSensitiveInference: !!a.basedOnSensitiveInference,
  };
}

type CandidateDraftInput = Omit<Partial<Candidate>, "attributes"> & { attributes?: Partial<CandidateAttributes> };

export function normalizeCandidateDraft(c: CandidateDraftInput, clues: Clue[]): Omit<Candidate, "id" | "sessionId"> {
  const concept = str(c.concept, "A thoughtful gift idea");
  const searchTerms = strArr(c.searchTerms);
  return {
    concept,
    whatItIs: str(c.whatItIs, ""),
    category: str(c.category, "Idea"),
    strategyType: c.strategyType,
    attributes: normalizeAttributes(c.attributes),
    supportingClueIds: validClueIds(c.supportingClueIds, clues),
    contradictingClueIds: validClueIds(c.contradictingClueIds, clues),
    whyWorks: str(c.whyWorks, "It connects to what you've told us about them."),
    whyFails: str(c.whyFails, "Confidence is limited — confirm a few more clues to be sure."),
    personalisationIdea: str(c.personalisationIdea, "Add a short handwritten note about why you chose it."),
    verificationQuestion: str(c.verificationQuestion, "Does this feel right for them?"),
    // Never leave search empty — fall back to the concept so shopping links resolve.
    searchTerms: searchTerms.length ? searchTerms : [concept],
    giftReceiptAdvice: str(c.giftReceiptAdvice, "—"),
  };
}

export function normalizeStrategyDraft(s: Partial<Strategy>, clues: Clue[]): Omit<Strategy, "id" | "sessionId"> {
  const known = new Set(STRATEGY_TYPES);
  const min = nonNeg(s.budgetRangeMin, 0);
  return {
    type: (typeof s.type === "string" && known.has(s.type as StrategyType) ? s.type : "experience") as StrategyType,
    title: str(s.title, "A way to give"),
    whyFits: str(s.whyFits, "Grounded in what you know about them."),
    supportingClueIds: validClueIds(s.supportingClueIds, clues),
    confidence: num(s.confidence, 0.5),
    failureModes: strArr(s.failureModes),
    budgetRangeMin: Math.round(min),
    budgetRangeMax: Math.round(Math.max(min, nonNeg(s.budgetRangeMax, min))),
    standoutVsBundle: str(s.standoutVsBundle, "Works as one standout gift or a small bundle."),
    giverFeeling: str(s.giverFeeling, "Shows real thought about who they are."),
    strongerIf: str(s.strongerIf, "One more confirmed clue would sharpen this."),
  };
}

// ── Clue classification (heuristic fallback for the AI classifier) ──────────

export const CLUE_CLASS_DESCRIPTIONS: Record<ClueCategory, string> = {
  spark: "an interest or hobby they're into",
  style: "a taste or aesthetic preference (colours, materials, look)",
  "anti-gift": "something to avoid — a dislike, clutter, or hard boundary",
  existing: "something they already own or have already tried",
  someday: "a promise or 'someday' — something you both keep meaning to do",
  friction: "an effort/upkeep aversion, or something they need or struggle with",
  practical: "an everyday routine or lifestyle detail/constraint (space, time)",
  nostalgia: "a shared memory worth building on",
  identity: "a recent life change or who they're becoming",
  "past-reaction": "how they reacted to a past gift",
};

export const CLUE_CATS = Object.keys(CLUE_CLASS_DESCRIPTIONS) as [ClueCategory, ...ClueCategory[]];

export function heuristicClassify(text: string): ClueCategory {
  const t = text.toLowerCase();
  const has = (...w: string[]) => w.some((x) => t.includes(x));
  if (has("already", "owns", "has a", "has the", "already has", "tried", "bought one")) return "existing";
  if (has("hate", "hates", "dislike", "avoid", "clutter", "annoy", "too much", "can't stand", "no more")) return "anti-gift";
  if (has("loved the", "used it", "returned", "exchanged", "reacted", "best gift", "favourite gift")) return "past-reaction";
  if (has("keep meaning", "someday", "wants to", "always says", "keeps saying", "promised", "never organises", "postpon")) return "someday";
  if (has("started", "recently got into", "obsessed", "new hobby", "into ", "picked up")) return "spark";
  if (has("new job", "moved", "promotion", "graduated", "changed", "new chapter", "just became")) return "identity";
  if (has("misses", "remember when", "that time", "reminds", "memory", "story about")) return "nostalgia";
  if (has("worn out", "broken", "needs", "need a", "replace", "falling apart")) return "friction";
  if (has("colour", "color", "style", "aesthetic", "minimalist", "design", "palette", "vintage")) return "style";
  if (has("busy", "small apartment", "no space", "free on", "schedule", "lives in", "every morning", "routine")) return "practical";
  return "spark";
}

// ── Personalised topic extraction (from profile OR confirmed clues) ─────────

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "for", "with", "is", "are", "was", "were", "be",
  "been", "being", "he", "she", "they", "him", "her", "them", "his", "their", "it", "its", "that", "this", "these",
  "those", "i", "we", "you", "me", "my", "our", "your", "not", "no", "never", "keeps", "keep", "saying", "says",
  "said", "wants", "want", "really", "recently", "started", "start", "frequently", "shares", "share", "does", "do",
  "need", "needs", "another", "likes", "like", "loves", "love", "prefers", "prefer", "always", "usually", "into",
  "about", "abt", "get", "gets", "getting", "something", "someone", "new", "also", "just", "very", "more", "most",
  "than", "then", "when", "where", "how", "what", "who", "already", "owns", "own", "has", "have", "had", "lives",
  "live", "living", "dislikes", "dislike", "enjoys", "enjoy", "genuinely", "usually",
  "got", "gotten", "seriously", "lately", "super", "totally", "quite", "pretty", "actually", "basically", "kind",
  "sort", "serious", "meaning", "meant", "make", "makes", "making", "time", "never", "visit",
]);

function cleanPhrase(meaning: string): string {
  return meaning
    .replace(/^[^:]{1,24}:\s*/, "") // strip an interview "Label: " prefix
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.]+$/, "");
}

export function keywords(text: string, name: string, n = 3): string[] {
  const skipName = new Set(name.toLowerCase().split(/\s+/));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of cleanPhrase(text).toLowerCase().split(/[^a-z]+/)) {
    if (raw.length < 3 || STOPWORDS.has(raw) || skipName.has(raw) || seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
    if (out.length >= n) break;
  }
  return out;
}

interface Topic {
  phrase: string;
  keywords: string[];
  clueId?: string;
}

function interestTopic(person: PersonDoc, cc: Clue[]): Topic {
  const w = person.profile.world;
  const explicit = [...w.hobbies, ...w.newInterests].find((x) => x.trim().length > 0);
  if (explicit) return { phrase: explicit, keywords: keywords(explicit, person.recipient.name) };
  const order: ClueCategory[] = ["spark", "someday", "identity", "practical", "style"];
  for (const cat of order) {
    const clue = cc.find((c) => c.category === cat);
    if (clue) return { phrase: cleanPhrase(clue.meaning), keywords: keywords(clue.meaning, person.recipient.name), clueId: clue.id };
  }
  return { phrase: "things they enjoy", keywords: [] };
}

function shorten(text: string, words = 10): string {
  const parts = cleanPhrase(text).split(" ");
  return parts.length <= words ? cleanPhrase(text) : parts.slice(0, words).join(" ") + "…";
}

// ── Deterministic, personalised fallbacks ───────────────────────────────────

export function fallbackStrategies(person: PersonDoc, clues: Clue[], sessionId: string): Strategy[] {
  const cc = confirmed(clues);
  const has = (cat: ClueCategory) => cc.filter((c) => c.category === cat);
  const p = person.profile;
  const budget = p.budget.total || 3000;
  const topic = interestTopic(person, cc);
  const picks: Array<Omit<Strategy, "id" | "sessionId">> = [];

  const add = (
    type: StrategyType,
    title: string,
    whyFits: string,
    supporting: Clue[],
    confidence: number,
    strongerIf: string,
  ) =>
    picks.push({
      type,
      title,
      whyFits,
      supportingClueIds: supporting.map((c) => c.id),
      confidence,
      failureModes: [],
      budgetRangeMin: Math.round(budget * 0.3),
      budgetRangeMax: budget,
      standoutVsBundle: "Works as one standout gift or a small bundle.",
      giverFeeling: "Grounded in something you actually know about them.",
      strongerIf,
    });

  // Each entry is a DIFFERENT mechanism on a DIFFERENT clue combination, so the
  // shortlist never collapses into wordings of the same idea.
  const someday = has("someday");
  if (someday.length)
    add("complete", "Finish a 'someday'", `Turns “${shorten(someday[0].meaning)}” into something real.`, someday, 0.7, "Confirming a date that works would make this concrete.");
  const spark = has("spark");
  if (spark.length)
    add("enable", "Deepen a new interest", `Supports their interest in ${topic.keywords.join(" ") || "something new"}.`, spark, 0.65, "Knowing what they already own for it would sharpen the pick.");
  if (p.dispositions.objectExperience >= 55 || has("past-reaction").length)
    add("experience", "Create shared time", "They lean towards experiences and shared moments.", has("past-reaction"), 0.6, "A shared memory or free-afternoon habit would make it specific.");
  const friction = has("friction");
  if (friction.length)
    add("replace", "Fix a friction", `Removes a recurring hassle: “${shorten(friction[0].meaning)}”.`, friction, 0.6, "The exact worn-out item would make the replacement precise.");
  const nostalgia = has("nostalgia");
  if (nostalgia.length)
    add("remember", "Preserve a memory", "Honours a shared memory.", nostalgia, 0.6, "The specific moment or photo to feature would strengthen it.");
  if (p.world.mediaFandoms.length)
    add("fandom", "Lean into a fandom", "Connects to something they love.", spark, 0.5, "Which fandom and format they prefer would sharpen it.");
  if (p.dispositions.handmadeOpenness >= 60)
    add("handmade", "Make something", "They're open to handmade effort.", [], 0.5, "A hint of their taste (colour or material) would guide the make.");

  if (picks.length === 0)
    add("experience", "Create shared time", "A meaningful default while you gather more clues.", [], 0.4, "Any confirmed interest would make this far more specific.");

  // Similarity check: drop near-duplicate mechanisms/clue-combos, keep stronger.
  return dedupeStrategies(picks)
    .slice(0, 5)
    .map((s) => ({ ...s, id: crypto.randomUUID(), sessionId }));
}

/** Pick a sensible gift form when the model didn't specify one. */
export function formForStrategy(strategyType: StrategyType | undefined): CandidateAttributes["form"] {
  switch (strategyType) {
    case "experience":
      return "experience";
    case "handmade":
      return "handmade";
    case "bundle":
      return "bundle";
    case "indulgence":
      return "consumable";
    default:
      return "object";
  }
}

/**
 * Derive the full 0-1 attribute set deterministically from a gift's form,
 * strategy, the recipient's dispositions, and a price range. We ask the AI only
 * for the concrete content (title, price, reasoning) — not 14 fine-grained
 * numbers, which the fast model returns unreliably and which are really the
 * deterministic layer's job anyway.
 */
export function deriveAttributes(
  form: CandidateAttributes["form"],
  strategyType: StrategyType | undefined,
  budget: number,
  costMin: unknown,
  costMax: unknown,
): CandidateAttributes {
  const b = budget || 3000;
  const FRAC: Record<CandidateAttributes["form"], [number, number]> = {
    experience: [0.4, 0.9],
    object: [0.3, 0.75],
    handmade: [0.15, 0.45],
    consumable: [0.2, 0.5],
    bundle: [0.4, 0.9],
  };
  const [flo, fhi] = FRAC[form];
  const lo = nonNeg(costMin, Math.round(b * flo));
  const hi = Math.max(lo, nonNeg(costMax, Math.round(b * fhi)));
  const base = attr(form, { estimatedCostMin: lo, estimatedCostMax: hi });
  switch (strategyType) {
    case "experience":
      return normalizeAttributes({ ...base, personalMeaningPotential: 0.8, memoryDurability: 0.85, noveltyForRecipient: 0.7 });
    case "remember":
      return normalizeAttributes({ ...base, personalMeaningPotential: 0.85, clutterFootprint: 0.2, displayability: 0.6, memoryDurability: 0.75 });
    case "upgrade":
    case "replace":
      return normalizeAttributes({ ...base, likelyUse: 0.8, longevity: 0.7 });
    case "enable":
      return normalizeAttributes({ ...base, likelyUse: 0.75, noveltyForRecipient: 0.6 });
    case "handmade":
      return normalizeAttributes({ ...base, personalMeaningPotential: 0.8, skillRequired: 0.4 });
    default:
      return base;
  }
}

function attr(form: CandidateAttributes["form"], over: Partial<CandidateAttributes>): CandidateAttributes {
  return normalizeAttributes({
    form,
    likelyUse: 0.5,
    personalMeaningPotential: form === "experience" ? 0.7 : 0.5,
    noveltyForRecipient: 0.6,
    clutterFootprint: form === "experience" ? 0.05 : 0.4,
    maintenanceLoad: form === "experience" ? 0.05 : 0.3,
    schedulingLoad: form === "experience" ? 0.5 : 0.05,
    skillRequired: 0.2,
    spaceRequired: form === "experience" ? 0 : 0.3,
    intimacyLevel: 0.4,
    displayability: 0.4,
    longevity: 0.5,
    memoryDurability: form === "experience" ? 0.8 : 0.3,
    requiresSize: false,
    requiresCompat: false,
    estimatedCostMin: 500,
    estimatedCostMax: 2000,
    deliveryDays: 5,
    ...over,
  });
}

type Draft = Omit<Candidate, "id" | "sessionId">;

/**
 * Deterministic fallbacks that are still CONCRETE and actionable — every idea
 * names a specific thing to buy or arrange (a class, a kit, a booked outing, a
 * framed keepsake), embedding the recipient's own clue topics. Never emits the
 * vague templates ("a quality piece", "a shared experience", "something
 * handmade", "their main interest") and never references demo/Maya data. Used
 * only when AI is unavailable/blocked; confidence stays honest (unsupported
 * ideas score low because they carry no supporting clue ids).
 */
export function fallbackCandidates(
  person: PersonDoc,
  clues: Clue[],
  _strategies: Strategy[],
  sessionId: string,
): Candidate[] {
  const cc = confirmed(clues);
  const budget = person.profile.budget.total || 3000;
  const loc = person.recipient.deliveryLocation?.trim();
  const near = loc ? ` in ${loc}` : "";
  const byCat = (cat: ClueCategory) => cc.filter((c) => c.category === cat);
  const firstOf = (...cats: ClueCategory[]) => {
    for (const cat of cats) {
      const f = byCat(cat)[0];
      if (f) return f;
    }
    return undefined;
  };
  const money = (lo: number, hi: number) => ({
    estimatedCostMin: Math.round(budget * lo),
    estimatedCostMax: Math.round(budget * hi),
  });

  const topic = interestTopic(person, cc);
  const kw = topic.keywords.slice(0, 2).join(" ");
  const thing = kw || (topic.phrase !== "things they enjoy" ? shorten(topic.phrase, 3) : "");
  const out: Draft[] = [];

  const interest = firstOf("spark", "identity", "practical", "style");
  if (thing && interest) {
    out.push({
      concept: `A hands-on ${thing} class or workshop`,
      whatItIs: `Book a beginner-friendly ${thing} session or a short course${near} — pay ahead and gift the booking.`,
      category: "Experience",
      strategyType: "experience",
      attributes: attr("experience", { ...money(0.4, 0.9), personalMeaningPotential: 0.82, memoryDurability: 0.85, noveltyForRecipient: 0.7 }),
      supportingClueIds: [interest.id, ...byCat("someday").slice(0, 1).map((c) => c.id)],
      contradictingClueIds: [],
      whyWorks: `Turns their interest in ${thing} into real time actually doing it.`,
      whyFails: `Depends on a date that works and a class actually running${near}.`,
      personalisationIdea: "Go together, then frame a photo from the day afterwards.",
      verificationQuestion: `Have they mentioned wanting to take a proper ${thing} class?`,
      searchTerms: [`${thing} class${near}`, `${thing} workshop for beginners`],
      giftReceiptAdvice: "No gift receipt needed for an experience.",
    });
    out.push({
      concept: `An upgrade to their ${thing} gear`,
      whatItIs: `A nicer version of the ${thing} tool they use most, or a well-reviewed ${thing} kit.`,
      category: "Hobby gear",
      strategyType: "upgrade",
      attributes: attr("object", { ...money(0.3, 0.7), likelyUse: 0.78, noveltyForRecipient: 0.55 }),
      supportingClueIds: [interest.id],
      contradictingClueIds: byCat("existing").slice(0, 1).map((c) => c.id),
      whyWorks: `Elevates something they already reach for while doing ${thing}.`,
      whyFails: "They may already own a good one — check before buying.",
      personalisationIdea: `Add a note pointing to a ${thing} resource you found for them.`,
      verificationQuestion: `What do they already own for ${thing}?`,
      searchTerms: [`best ${thing} kit`, `premium ${thing} gear`],
      giftReceiptAdvice: "Include a gift receipt in case of duplicates.",
    });
  }

  const someday = byCat("someday")[0];
  if (someday) {
    const plan = shorten(cleanPhrase(someday.meaning), 8);
    out.push({
      concept: `Make “${plan}” actually happen`,
      whatItIs: `Plan, pre-book and gift the “${plan}” outing they keep postponing${near}.`,
      category: "Experience",
      strategyType: "complete",
      attributes: attr("experience", { ...money(0.3, 0.8), personalMeaningPotential: 0.85, memoryDurability: 0.85, schedulingLoad: 0.55 }),
      supportingClueIds: [someday.id],
      contradictingClueIds: [],
      whyWorks: "Removes the friction that stops them doing something they already want to do.",
      whyFails: "The wish may have cooled, or the timing may be hard to coordinate.",
      personalisationIdea: "Hand them a card that quotes their own words back to them.",
      verificationQuestion: "Is a free afternoon in the next few weeks realistic for them?",
      searchTerms: [`${kw || plan} experience${near}`.trim(), `${kw || plan}${near} booking`.trim()],
      giftReceiptAdvice: "No gift receipt needed — it's an arranged outing.",
    });
  }

  const memory = byCat("nostalgia")[0];
  if (memory) {
    const mem = shorten(cleanPhrase(memory.meaning), 8);
    out.push({
      concept: `A framed keepsake from “${mem}”`,
      whatItIs: `A framed photo or a small custom print referencing “${mem}”.`,
      category: "Keepsake",
      strategyType: "remember",
      attributes: attr("handmade", { ...money(0.15, 0.4), personalMeaningPotential: 0.85, clutterFootprint: 0.2, memoryDurability: 0.75, displayability: 0.6 }),
      supportingClueIds: [memory.id],
      contradictingClueIds: [],
      whyWorks: "Anchors a specific memory the two of you share.",
      whyFails: "Can read as clutter if it isn't done tastefully.",
      personalisationIdea: "Reference the exact moment — a date, a place, a line you both quote.",
      verificationQuestion: "Which shared moment matters most to them?",
      searchTerms: ["custom framed photo print", "personalised keepsake"],
      giftReceiptAdvice: "Personalised — a gift receipt won't apply.",
    });
  }

  const need = firstOf("friction");
  if (need && out.length < 5) {
    const item = shorten(cleanPhrase(need.meaning), 6);
    out.push({
      concept: `A sturdier replacement for what's behind “${item}”`,
      whatItIs: `Replace or upgrade the worn-out thing behind “${item}” with a durable version.`,
      category: "Everyday",
      strategyType: "replace",
      attributes: attr("object", { ...money(0.25, 0.6), likelyUse: 0.8, longevity: 0.7 }),
      supportingClueIds: [need.id],
      contradictingClueIds: [],
      whyWorks: "Removes a recurring, low-grade annoyance they live with.",
      whyFails: "Practical rather than exciting — quieter than a standout gift.",
      personalisationIdea: "Pick the version in a colour or finish that matches their taste.",
      verificationQuestion: "Which everyday thing frustrates them the most right now?",
      searchTerms: [`durable ${kw || item}`.trim(), `${kw || item} replacement`.trim()],
      giftReceiptAdvice: "Include a gift receipt.",
    });
  }

  // No topic and no clues to build on — still concrete, but honestly low-confidence.
  if (out.length === 0) {
    out.push(
      {
        concept: "An experience day they choose",
        whatItIs: `A gift card for an activity — a class, a tasting, or a day out${near} — that they pick.`,
        category: "Experience",
        strategyType: "experience",
        attributes: attr("experience", { ...money(0.4, 0.9), personalMeaningPotential: 0.6 }),
        supportingClueIds: [],
        contradictingClueIds: [],
        whyWorks: "Gives them something to look forward to without guessing the specifics.",
        whyFails: "Less personal than a specific idea — add a clue or two to sharpen it.",
        personalisationIdea: "Suggest two or three options you'd happily join them for.",
        verificationQuestion: "What have they said they'd love to try lately?",
        searchTerms: [`experience gift card${near}`.trim()],
        giftReceiptAdvice: "—",
      },
      {
        concept: "A framed photo of a shared moment",
        whatItIs: "Print and frame a favourite photo of the two of you.",
        category: "Keepsake",
        strategyType: "remember",
        attributes: attr("handmade", { ...money(0.15, 0.4), personalMeaningPotential: 0.7, clutterFootprint: 0.2, displayability: 0.6 }),
        supportingClueIds: [],
        contradictingClueIds: [],
        whyWorks: "Personal and low-clutter, even before you know much.",
        whyFails: "Needs a photo that actually means something to them.",
        personalisationIdea: "Choose a frame that suits where they'd display it.",
        verificationQuestion: "Where would they likely put a framed photo?",
        searchTerms: ["custom framed photo print"],
        giftReceiptAdvice: "Personalised — a gift receipt won't apply.",
      },
    );
  }

  return out.slice(0, 5).map((c) => ({ ...c, id: crypto.randomUUID(), sessionId }));
}
