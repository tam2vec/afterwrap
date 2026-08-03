// AI service. Produces STRUCTURED, validated, editable outputs (strategies,
// candidate concepts) via backend generateObject. The AI only *interprets* and
// proposes attributes/narration — it never emits a score. Every call is
// cache-first (content-hash keyed) so re-opening never re-spends credits, and
// every call has a deterministic, personalised fallback (see ai-normalize.ts) so
// the app stays usable with AI disabled, blocked, or when the model returns
// unusable output.
//
// Schemas are intentionally LENIENT (coerced + optional): the model only has to
// get close, and ai-normalize clamps/fills every field before scoring. A strict
// schema made generation fail (NoObjectGeneratedError) and always fall back.

import { generateObject, glaze, GlazeAIError, z } from "@glaze/core/ai";
import { logger } from "@glaze/core/backend";

import type {
  AiResult,
  Candidate,
  Clue,
  ClueClassification,
  PersonDoc,
  Strategy,
  StrategyType,
} from "./types.js";
import { getCached, setCached } from "./storage.js";
import {
  CLUE_CATS,
  CLUE_CLASS_DESCRIPTIONS,
  confirmed,
  dedupeStrategies,
  deriveAttributes,
  fallbackCandidates,
  fallbackStrategies,
  formForStrategy,
  heuristicClassify,
  normalizeCandidateDraft,
  normalizeStrategyDraft,
  num,
  STRATEGY_TYPES,
} from "./ai-normalize.js";

const PROMPT_VERSION = "v2";

const SENSITIVE_INSTRUCTION =
  "NEVER infer or reference body size, health, religion, sexuality, pregnancy, income, or other sensitive traits. " +
  "Do NOT invent exact products, brands, prices, ratings, stock, or delivery dates — estimatedCost is a rough range estimate only. " +
  "Base every idea on the confirmed clues and stated profile, not on age/gender/relationship stereotypes.";

function djb2(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = (h * 33) ^ input.charCodeAt(i);
  return (h >>> 0).toString(36);
}

function profileSlice(person: PersonDoc): string {
  const p = person.profile;
  return JSON.stringify({
    relationship: person.recipient.relationship,
    region: person.recipient.region,
    currency: person.recipient.currency,
    budget: p.budget,
    dispositions: p.dispositions,
    taste: p.taste,
    world: p.world,
    rel: p.relationshipContext,
  });
}

function clueDigest(clues: Clue[]): string {
  return JSON.stringify(
    confirmed(clues)
      .map((c) => `${c.id}:${c.category}:${c.status}:${c.confidence}`)
      .sort(),
  );
}

function mapBlocked(error: unknown): AiResult<never>["blocked"] | null {
  if (error instanceof GlazeAIError) return error.state;
  return null;
}

// ── Lenient zod schemas (no scores) ─────────────────────────────────────────

const optNum = z.coerce.number().optional();
const optStr = z.string().optional();
// Tolerant list: the fast model often returns these as a single string instead
// of an array (e.g. searchTerms). Accept either; normalize coerces to string[].
const strList = z.union([z.array(z.string()), z.string()]).optional();
const strategyEnum = z.enum(STRATEGY_TYPES as [StrategyType, ...StrategyType[]]).optional();

const strategySchema = z.object({
  type: strategyEnum,
  title: optStr,
  whyFits: optStr,
  supportingClueIds: strList,
  confidence: optNum,
  failureModes: strList,
  budgetRangeMin: optNum,
  budgetRangeMax: optNum,
  standoutVsBundle: optStr,
  giverFeeling: optStr,
  strongerIf: optStr,
});

type AiStrategy = z.infer<typeof strategySchema>;

// Small, all-optional schema mirroring the (reliably-working) strategy schema:
// only concrete content + a form hint, no required fields and no numbers. The
// 0-1 attribute vector AND the price range are derived deterministically
// (deriveAttributes) rather than requested from the model. Asking the fast model
// for a required field or a nested number vector made generateObject reject the
// response ("did not match schema") and fall back every time.
const candidateSchema = z.object({
  concept: optStr,
  whatItIs: optStr,
  category: optStr,
  // Tolerant strings, validated in code — a strict enum here rejects the whole
  // response whenever the fast model invents a form/strategy value.
  strategyType: optStr,
  form: optStr,
  supportingClueIds: strList,
  contradictingClueIds: strList,
  whyWorks: optStr,
  whyFails: optStr,
  personalisationIdea: optStr,
  verificationQuestion: optStr,
  searchTerms: strList,
  giftReceiptAdvice: optStr,
});

type AiCandidate = z.infer<typeof candidateSchema>;

// ── Strategies ──────────────────────────────────────────────────────────────

export async function generateStrategies(args: {
  sessionId: string;
  person: PersonDoc;
  clues: Clue[];
  useAI: boolean;
}): Promise<AiResult<Strategy[]>> {
  const { sessionId, person, clues, useAI } = args;
  const cacheKey = `strat:${PROMPT_VERSION}:${djb2(profileSlice(person) + clueDigest(clues))}`;

  if (useAI) {
    const cached = await getCached<Omit<Strategy, "id" | "sessionId">[]>(cacheKey);
    if (cached) return { ok: true, data: withStrategyIds(cached, sessionId), fromCache: true };
  }

  if (!useAI) {
    return { ok: true, data: fallbackStrategies(person, clues, sessionId), usedFallback: true };
  }

  try {
    const { object } = await generateObject({
      model: glaze("fast"),
      schema: z.object({ strategies: z.array(strategySchema).min(3).max(6) }),
      system:
        `You are a thoughtful gift strategist. ${SENSITIVE_INSTRUCTION} ` +
        `Return 4-5 strategies that differ in the REASON the gift works (its mechanism), NOT in wording. ` +
        `Draw on distinct mechanisms where the clues support them: remove a recurring friction; enable a curiosity or new chapter; ` +
        `create meaningful shared time; upgrade something used frequently; preserve a memory or inside joke; give permission to indulge; ` +
        `or an anti-gift (arranging, repairing, or completing something). ` +
        `NEVER return multiple strategies that are essentially "buy something for their main interest". ` +
        `Each strategy must use a DIFFERENT combination of the provided clue ids. Only reference clue ids that were provided.`,
      prompt: strategyPrompt(person, clues),
    });
    // Similarity check: collapse strategies that share a mechanism + clue combo.
    const cleaned = dedupeStrategies<Omit<Strategy, "id" | "sessionId">>(
      object.strategies.map((s: AiStrategy) => normalizeStrategyDraft(s, clues)),
    ).slice(0, 5);
    await setCached(cacheKey, cleaned);
    return { ok: true, data: withStrategyIds(cleaned, sessionId) };
  } catch (error) {
    const blocked = mapBlocked(error);
    if (!blocked) logger.warn("ai", "strategy generation failed, using fallback", { error: String(error) });
    return {
      ok: true,
      data: fallbackStrategies(person, clues, sessionId),
      usedFallback: true,
      blocked: blocked ?? undefined,
    };
  }
}

function withStrategyIds(list: Omit<Strategy, "id" | "sessionId">[], sessionId: string): Strategy[] {
  return list.map((s) => ({ ...s, id: crypto.randomUUID(), sessionId }));
}

function strategyPrompt(person: PersonDoc, clues: Clue[]): string {
  const c = confirmed(clues).map((cl) => `- [${cl.id}] (${cl.category}, conf ${cl.confidence}) ${cl.meaning}`);
  return [
    `Recipient profile:\n${profileSlice(person)}`,
    `Confirmed clues:\n${c.join("\n") || "(none yet)"}`,
    `Currency: ${person.recipient.currency}. Total budget: ${person.profile.budget.total}.`,
    `Produce 4-5 gift STRATEGIES (not products) that each work for a DIFFERENT reason. Prefer strategy types the clues actually support; do not force unsupported ones.`,
    `For EACH strategy provide:`,
    `- title + whyFits: one sentence naming the distinct gift logic (the mechanism).`,
    `- supportingClueIds: a DIFFERENT combination of the clue ids above per strategy.`,
    `- strongerIf: what one further piece of information would make this strategy stronger.`,
  ].join("\n\n");
}

// ── Candidates ────────────────────────────────────────────────────────────

export async function generateCandidates(args: {
  sessionId: string;
  person: PersonDoc;
  clues: Clue[];
  strategies: Strategy[];
  useAI: boolean;
}): Promise<AiResult<Candidate[]>> {
  const { sessionId, person, clues, strategies, useAI } = args;
  const stratDigest = strategies.map((s) => s.type).sort().join(",");
  const cacheKey = `cand:${PROMPT_VERSION}:${djb2(profileSlice(person) + clueDigest(clues) + stratDigest)}`;

  if (useAI) {
    const cached = await getCached<Omit<Candidate, "id" | "sessionId">[]>(cacheKey);
    if (cached) return { ok: true, data: withCandidateIds(cached, sessionId), fromCache: true };
  }

  if (!useAI) {
    return { ok: true, data: fallbackCandidates(person, clues, strategies, sessionId), usedFallback: true };
  }

  try {
    const { object } = await generateObject({
      model: glaze("fast"),
      schema: z.object({ candidates: z.array(candidateSchema).min(1).max(6) }),
      system:
        `You are a careful, specific gift advisor. ${SENSITIVE_INSTRUCTION} ` +
        `Every candidate must be a CONCRETE, real gift the giver could actually buy or arrange this week — name the specific thing ` +
        `(e.g. "a prepaid film-development & scanning package", "a guided old-city photo walk for two"). ` +
        `NEVER return vague category templates like "a quality piece", "a shared experience", "something handmade", or "their main interest". ` +
        `Return 3-5 genuinely DIFFERENT ideas (distinct forms/strategies), each grounded in the confirmed clues. ` +
        `Keep each idea realistically affordable within a ${person.recipient.currency} gift budget for region ${person.recipient.region}. ` +
        `searchTerms must be a precise query a shop or search engine would understand in that region. ` +
        `Set form to one of experience|object|handmade|bundle|consumable. Only reference provided clue ids.`,
      prompt: candidatePrompt(person, clues, strategies),
    });
    const budget = person.profile.budget.total;
    // Keep only concepts the model actually named (never surface a generic
    // default concept), deriving price + attributes deterministically.
    const FORMS = ["experience", "object", "handmade", "bundle", "consumable"] as const;
    const cleaned: Array<Omit<Candidate, "id" | "sessionId">> = object.candidates
      .filter((c: AiCandidate) => typeof c.concept === "string" && c.concept.trim().length > 3)
      .map((c: AiCandidate) => {
        const strategyType = STRATEGY_TYPES.includes(c.strategyType as StrategyType)
          ? (c.strategyType as StrategyType)
          : undefined;
        const form = (FORMS as readonly string[]).includes(c.form ?? "")
          ? (c.form as (typeof FORMS)[number])
          : formForStrategy(strategyType);
        const attributes = deriveAttributes(form, strategyType, budget, undefined, undefined);
        return normalizeCandidateDraft({ ...c, strategyType, attributes }, clues);
      });

    // If the model returned too few usable concepts, top up with concrete
    // (never generic) fallback ideas so the shortlist is always 3-5.
    if (cleaned.length < 3) {
      const seen = new Set(cleaned.map((c) => c.concept.toLowerCase()));
      for (const fb of fallbackCandidates(person, clues, strategies, sessionId)) {
        if (cleaned.length >= 4) break;
        if (seen.has(fb.concept.toLowerCase())) continue;
        const { id: _id, sessionId: _sid, ...draft } = fb;
        cleaned.push(draft);
      }
    }

    const finalDrafts = cleaned.slice(0, 5);
    await setCached(cacheKey, finalDrafts);
    return { ok: true, data: withCandidateIds(finalDrafts, sessionId) };
  } catch (error) {
    const blocked = mapBlocked(error);
    if (!blocked) logger.warn("ai", "candidate generation failed, using fallback", { error: String(error) });
    return {
      ok: true,
      data: fallbackCandidates(person, clues, strategies, sessionId),
      usedFallback: true,
      blocked: blocked ?? undefined,
    };
  }
}

function withCandidateIds(list: Omit<Candidate, "id" | "sessionId">[], sessionId: string): Candidate[] {
  return list.map((c) => ({ ...c, id: crypto.randomUUID(), sessionId }));
}

function candidatePrompt(person: PersonDoc, clues: Clue[], strategies: Strategy[]): string {
  const c = confirmed(clues).map((cl) => `- [${cl.id}] (${cl.category}) ${cl.meaning}`);
  const s = strategies.map((st) => `- ${st.type}: ${st.title} — ${st.whyFits}`);
  const loc = person.recipient.deliveryLocation ? ` They are in ${person.recipient.deliveryLocation}.` : "";
  return [
    `Recipient profile:\n${profileSlice(person)}`,
    `Confirmed clues:\n${c.join("\n") || "(none)"}`,
    `Chosen strategies:\n${s.join("\n")}`,
    `Currency: ${person.recipient.currency}. Remaining budget: ${person.profile.budget.total - person.profile.budget.allocated}.${loc}`,
    `Produce 3-5 DIVERSE, CONCRETE gift concepts spanning these strategies, grounded in the clues above.`,
    `For EACH concept provide:`,
    `- concept: a specific, nameable gift title (not a category).`,
    `- whatItIs: one sentence on exactly what the giver buys or arranges.`,
    `- form: experience | object | handmade | bundle | consumable.`,
    `- whyWorks: a brief sentence on why this gift fits — reference the evidence naturally (e.g. "connects to their recent interest in..."), but NEVER cite clue IDs.`,
    `- whyFails: the most likely way it disappoints.`,
    `- personalisationIdea: how to make it clearly personal.`,
    `- verificationQuestion: how to check it fits WITHOUT spoiling the surprise.`,
    `- searchTerms: one precise ${person.recipient.region} search/shopping query.`,
    `- supportingClueIds / contradictingClueIds: from the ids above (set contradicting for clues a concept works against, e.g. an anti-gift or something already owned).`,
  ].join("\n\n");
}

// ── Clue classification (natural language → category, unconfirmed until approved) ──

export async function classifyClue(text: string, useAI: boolean): Promise<ClueClassification> {
  const trimmed = text.trim();
  if (!useAI) {
    return { category: heuristicClassify(trimmed), confidence: 0.5, understoodAs: trimmed, usedFallback: true };
  }
  try {
    const { object } = await generateObject({
      model: glaze("fast"),
      schema: z.object({
        category: z.enum(CLUE_CATS),
        understoodAs: z.string().optional(),
        confidence: z.coerce.number().optional(),
      }),
      system: `Classify a single natural-language observation about a gift recipient into exactly one category. ${SENSITIVE_INSTRUCTION} Categories: ${CLUE_CATS.map((c) => `${c} = ${CLUE_CLASS_DESCRIPTIONS[c]}`).join("; ")}. "understoodAs" is a short neutral paraphrase (max ~12 words).`,
      prompt: `Observation: "${trimmed}"`,
    });
    return {
      category: object.category,
      confidence: num(object.confidence, 0.6),
      understoodAs: object.understoodAs && object.understoodAs.trim().length > 0 ? object.understoodAs : trimmed,
    };
  } catch (error) {
    const blocked = mapBlocked(error);
    if (!blocked) logger.warn("ai", "clue classification failed, using heuristic", { error: String(error) });
    return {
      category: heuristicClassify(trimmed),
      confidence: 0.5,
      understoodAs: trimmed,
      usedFallback: true,
      blocked: blocked ?? undefined,
    };
  }
}
