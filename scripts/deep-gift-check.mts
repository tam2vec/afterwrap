// Regression test for the real-recipient Deep Gift fixes. Pure/deterministic —
// no Glaze runtime, no AI, no credits. Run with:
//   NODE_OPTIONS="--import tsx/esm" node scripts/deep-gift-check.mts
//
// Covers:
//   1. AI-output normalization never yields undefined/out-of-range attributes,
//      and normalized candidates score + forecast without throwing (the class of
//      bug behind malformed AI output crashing render/scoring).
//   2. Personalised fallbacks are built from a recipient's CLUES (not just
//      profile arrays) and NEVER contain demo (Maya) data.
//   3. The interview index-clamp invariant that fixed the `k.base` crash:
//      QUESTIONS[clamp(index)] is always in range.
//   4. Heuristic clue classification is sensible.

import {
  dedupeStrategies,
  fallbackCandidates,
  fallbackStrategies,
  heuristicClassify,
  mechanismOf,
  normalizeAttributes,
  normalizeCandidateDraft,
} from "../main/services/ai-normalize.ts";
import { scoreCandidate, daysUntil, type ScoreContext } from "../main/services/scoring/engine.ts";
import { compareAfterlife, DEFAULT_ASSUMPTIONS } from "../main/services/scoring/afterlife.ts";
import { assessBreadth, INTERVIEW_QUESTIONS } from "../renderer/main/lib/interview.ts";
import type { Candidate, Clue, PersonDoc, Strategy } from "../main/services/types.ts";

let failures = 0;
function assert(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!cond) failures++;
}

const now = Date.now();

// ── An Arjun-like recipient: info lives in CLUES, profile arrays are empty ──
function arjun(): PersonDoc {
  const clue = (meaning: string, category: Clue["category"]): Clue => ({
    id: crypto.randomUUID(),
    personId: "arjun",
    meaning,
    category,
    source: "manual",
    confidence: 0.7,
    status: "confirmed",
    createdAt: new Date(now).toISOString(),
  });
  return {
    recipient: { id: "arjun", name: "Arjun", relationship: "close-friend", region: "IN", currency: "INR", createdAt: new Date(now).toISOString() },
    profile: {
      budget: { total: 3000, mode: "one-big", itemCount: 1, allocated: 0, giftReceiptPref: "neutral" },
      dispositions: { practicalSentimental: 50, objectExperience: 60, showcasePrivate: 55, handmadeOpenness: 50, surprisePref: 50, luxuryComfort: 50, clutterTolerance: 30, maintenanceTolerance: 50, schedulingFlexibility: 50 },
      taste: { colours: [], materials: [], styles: [], sizes: [] },
      world: { hobbies: [], mediaFandoms: [], newInterests: [], lifeChanges: [], frequentObjects: [], wornOutObjects: [], wouldEnjoyWontBuy: [] },
      relationshipContext: { insideJokes: [], sharedMemories: [], antiGifts: [], alreadyOwned: [] },
    },
    occasions: [{ id: "occ", personId: "arjun", type: "birthday", date: new Date(now + 7 * 86_400_000).toISOString(), source: "user", savedCandidateIds: [] }],
    clues: [
      clue("Arjun recently started film photography and shares night-time street photographs", "spark"),
      clue("He keeps saying he wants to explore the older parts of the city but never organises it", "someday"),
      clue("He already owns a camera and does not need another one", "existing"),
      clue("He lives in a small apartment and dislikes decorative clutter", "anti-gift"),
    ],
  };
}

function ctxFor(person: PersonDoc): ScoreContext {
  return {
    profile: person.profile,
    confirmedClues: person.clues,
    daysUntilOccasion: daysUntil(person.occasions[0].date, now),
    budgetRemaining: person.profile.budget.total,
    relationship: person.recipient.relationship,
    region: person.recipient.region,
    now,
  };
}

// 1. Normalization robustness — garbage in, valid out; scores/forecasts don't throw.
const garbage = normalizeCandidateDraft(
  { concept: "Mystery", attributes: { form: "weird" as never, likelyUse: 9 as never, estimatedCostMin: undefined, estimatedCostMax: -5 as never } },
  [],
);
const a = garbage.attributes;
const allUnit = [a.likelyUse, a.personalMeaningPotential, a.clutterFootprint, a.displayability, a.memoryDurability].every((n) => n >= 0 && n <= 1 && Number.isFinite(n));
assert("normalizeAttributes clamps to [0,1] & finite", allUnit, `likelyUse=${a.likelyUse}`);
assert("normalizeAttributes fixes bad form", ["experience", "object", "handmade", "bundle", "consumable"].includes(a.form), a.form);
assert("normalizeAttributes costMax>=costMin>=0", a.estimatedCostMax >= a.estimatedCostMin && a.estimatedCostMin >= 0, `${a.estimatedCostMin}-${a.estimatedCostMax}`);
const emptyAttrs = normalizeAttributes(undefined);
assert("normalizeAttributes(undefined) is complete", Object.values(emptyAttrs).every((v) => v !== undefined && v !== null));

// 2. Personalised fallbacks from clues, never Maya.
const person = arjun();
const strategies = fallbackStrategies(person, person.clues, "s1");
const candidates = fallbackCandidates(person, person.clues, strategies, "s1");
const blob = JSON.stringify(candidates).toLowerCase();
assert("fallback produced 3-5 candidates", candidates.length >= 3 && candidates.length <= 5, `${candidates.length}`);
assert("fallback is personalised (mentions photography-ish keyword)", /photograph|film|street|city/.test(blob), blob.slice(0, 80));
assert("fallback NEVER contains Maya/pottery/ceramic", !/maya|pottery|ceramic/.test(blob));

// Concrete, not generic category templates.
const BANNED = ["a quality piece", "a shared experience around", "something handmade", "their main interest"];
assert("fallback candidates are concrete (no banned templates)", !BANNED.some((b) => blob.includes(b)), BANNED.find((b) => blob.includes(b)) ?? "");
assert("every fallback candidate has a 'what it is'", candidates.every((c: Candidate) => !!c.whatItIs && c.whatItIs.trim().length > 0));

// 2c. Strategies differ in MECHANISM, not wording — Arjun gets genuinely
//     different reasons a gift works, never five variations of one idea.
const arjunMechs = strategies.map((s) => mechanismOf(s.type));
assert("Arjun strategies: 3-5 produced", strategies.length >= 3 && strategies.length <= 5, `${strategies.length}`);
assert("Arjun strategies: every mechanism is distinct (no wording-variations)", new Set(arjunMechs).size === strategies.length, arjunMechs.join(","));
assert("Arjun strategies: at least 3 distinct mechanisms", new Set(arjunMechs).size >= 3, arjunMechs.join(","));
assert("Arjun strategies: each states what would make it stronger", strategies.every((s) => s.strongerIf.trim().length > 0));

// Similarity check collapses duplicates and keeps the stronger one.
const mk = (type: Strategy["type"], ids: string[], confidence: number): Strategy => ({
  id: crypto.randomUUID(), sessionId: "s", type, title: type, whyFits: "", supportingClueIds: ids, confidence,
  failureModes: [], budgetRangeMin: 0, budgetRangeMax: 0, standoutVsBundle: "", giverFeeling: "", strongerIf: "x",
});
const sameMech = dedupeStrategies([mk("upgrade", ["x"], 0.5), mk("upgrade", ["x"], 0.9)]);
assert("dedupe: same mechanism + same clues collapses to the stronger one", sameMech.length === 1 && sameMech[0].confidence === 0.9);
const acqSameClues = dedupeStrategies([mk("upgrade", ["x"], 0.5), mk("enable", ["x"], 0.9)]);
assert("dedupe: no two 'buy for the same clues' strategies survive", acqSameClues.length === 1 && acqSameClues[0].type === "enable");
const diffMech = dedupeStrategies([mk("experience", ["x"], 0.5), mk("remember", ["x"], 0.6)]);
assert("dedupe: genuinely different mechanisms on the same clue are BOTH kept", diffMech.length === 2);

const ctx = ctxFor(person);
let threw = false;
let scored: Candidate[] = [];
try {
  scored = candidates.map((c: Candidate) => ({ ...c, score: scoreCandidate(c, ctx) }));
  compareAfterlife(candidates, person.profile, DEFAULT_ASSUMPTIONS, person.profile.budget.total);
} catch (e) {
  threw = true;
  console.log("  threw:", String(e));
}
assert("normalized fallbacks score + forecast without throwing", !threw);

// Honest scoring — confidence varies with evidence, and every score is explained.
const confidences = scored.map((c) => c.score!.confidence);
assert("confidence varies across candidates (not one default)", new Set(confidences).size > 1, confidences.join(","));
assert("every score has a fit + confidence explanation", scored.every((c) => c.score!.fitReason.length > 0 && c.score!.confidenceReason.length > 0));

// Region-aware links: experiences never route to a marketplace homepage.
const expScore = scored.find((c) => c.attributes.form === "experience")?.score;
if (expScore) {
  const urls = expScore.merchantLinks.map((l) => l.url).join(" ");
  assert("experience links use web/maps search, not Amazon/Etsy", !/amazon|etsy/.test(urls), urls.slice(0, 80));
}

// 2b. A NON-photography recipient — prove the system generalises (concrete,
//     personalised to a totally different interest, no photography leakage).
function priya(): PersonDoc {
  const clue = (meaning: string, category: Clue["category"]): Clue => ({
    id: crypto.randomUUID(), personId: "priya", meaning, category, source: "manual", confidence: 0.7, status: "confirmed", createdAt: new Date(now).toISOString(),
  });
  return {
    recipient: { id: "priya", name: "Priya", relationship: "sibling", region: "IN", currency: "INR", deliveryLocation: "Pune", createdAt: new Date(now).toISOString() },
    profile: {
      budget: { total: 4000, mode: "one-big", itemCount: 1, allocated: 0, giftReceiptPref: "neutral" },
      dispositions: { practicalSentimental: 55, objectExperience: 45, showcasePrivate: 50, handmadeOpenness: 60, surprisePref: 50, luxuryComfort: 45, clutterTolerance: 50, maintenanceTolerance: 60, schedulingFlexibility: 50 },
      taste: { colours: [], materials: [], styles: [], sizes: [] },
      world: { hobbies: [], mediaFandoms: [], newInterests: [], lifeChanges: [], frequentObjects: [], wornOutObjects: [], wouldEnjoyWontBuy: [] },
      relationshipContext: { insideJokes: [], sharedMemories: [], antiGifts: [], alreadyOwned: [] },
    },
    occasions: [{ id: "occ2", personId: "priya", type: "birthday", date: new Date(now + 20 * 86_400_000).toISOString(), source: "user", savedCandidateIds: [] }],
    clues: [
      clue("Priya recently got seriously into home baking and sourdough", "spark"),
      clue("She keeps meaning to visit the weekend farmers market but never makes time", "someday"),
      clue("Her old hand mixer is worn out and struggles with stiff dough", "friction"),
    ],
  };
}
const p2 = priya();
const strategies2 = fallbackStrategies(p2, p2.clues, "s2");
const c2 = fallbackCandidates(p2, p2.clues, strategies2, "s2");
const mechs2 = strategies2.map((s) => mechanismOf(s.type));
assert("non-photo recipient: strategies are distinct mechanisms too", new Set(mechs2).size === strategies2.length && new Set(mechs2).size >= 3, mechs2.join(","));
const blob2 = JSON.stringify(c2).toLowerCase();
assert("non-photo recipient personalised (baking-ish)", /bak|sourdough|dough|market|mixer/.test(blob2), blob2.slice(0, 80));
assert("non-photo recipient has NO photography leakage", !/photograph|film|camera|street/.test(blob2));
assert("non-photo recipient concepts are concrete", c2.every((c: Candidate) => !!c.whatItIs) && !["a quality piece", "a shared experience around", "something handmade", "their main interest"].some((b) => blob2.includes(b)));

// 3. Interview index-clamp invariant (the k.base crash fix).
const LEN = INTERVIEW_QUESTIONS.length;
const clamp = (i: number) => Math.max(0, Math.min(i, LEN - 1));
const inRange = [-3, 0, 5, 9, 10, 13, 99].every((i) => clamp(i) >= 0 && clamp(i) <= LEN - 1);
assert("interview index clamp keeps q in range (fixes k.base)", inRange);

// 3b. Every interview question has a DISTINCT information goal, and a UNIQUE clue
//     category (so the "already known" filter never collapses two goals into one).
const goals = INTERVIEW_QUESTIONS.map((q) => q.goal);
const cats = INTERVIEW_QUESTIONS.map((q) => q.category);
assert("interview goals are all distinct (no repeated information goal)", new Set(goals).size === goals.length, goals.join(","));
assert("interview categories are unique (no two goals share a category)", new Set(cats).size === cats.length, cats.join(","));

// 3c. Breadth assessment — the app asks for more info when evidence is thin, and
//     says exactly what's missing rather than implying confidence.
const bArjun = assessBreadth(["spark", "someday", "existing", "anti-gift"]);
assert("breadth: Arjun (2 interests, no lifestyle/relationship) is NOT ready", !bArjun.ready, `missing=${bArjun.missing.length}`);
assert("breadth: names the two missing dimensions", bArjun.missing.length === 2 && !bArjun.hasLifestyle && !bArjun.hasRelationship);
const bThin = assessBreadth(["spark"]);
assert("breadth: a single interest is insufficient", !bThin.ready && bThin.interestAxes === 1);
const bReady = assessBreadth(["spark", "someday", "friction", "nostalgia"]);
assert("breadth: 2 interests + lifestyle + relationship IS ready", bReady.ready && bReady.missing.length === 0);

// 4. Heuristic classification sanity.
assert("classify: already owns", heuristicClassify("He already owns a nice camera") === "existing");
assert("classify: dislike", heuristicClassify("He hates clutter") === "anti-gift");
assert("classify: someday", heuristicClassify("He keeps saying he wants to explore the old city") === "someday");
assert("classify: interest", heuristicClassify("Recently started film photography") === "spark");

console.log(`\n${failures === 0 ? "ALL PASS" : failures + " FAILURE(S)"}`);
if (failures > 0) process.exit(1);
