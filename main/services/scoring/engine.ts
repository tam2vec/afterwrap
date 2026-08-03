// Deterministic gift-fit scoring engine. PURE: no fs, no IPC, no AI, no Date
// side effects beyond an injectable `now`. This is the source of truth for every
// number Afterwrap shows. AI only produces the structured attributes this
// consumes — never a score.

import type {
  Candidate,
  Clue,
  GiftForm,
  MerchantLink,
  Occasion,
  OccasionReadiness,
  Profile,
  ScoreResult,
  ScoreSubscores,
  TimingAssessment,
  Veto,
} from "../types.js";
import {
  CLUE_HALF_LIFE_DAYS,
  DEFAULT_INTIMACY_CEILING,
  INTIMACY_CEILING,
  WEIGHTS,
} from "./weights.js";

export interface ScoreContext {
  profile: Profile;
  confirmedClues: Clue[]; // confirmed/edited clues only
  daysUntilOccasion: number | null;
  budgetRemaining: number;
  relationship: string;
  region: string;
  deliveryLocation?: string; // recipient's city/area, for local-experience search
  now?: number;
}

const DAY_MS = 86_400_000;

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Exponential decay by half-life. Returns null when the clue has no date. */
function clueRecency(clue: Clue, now: number): number | null {
  const iso = clue.refreshedAt ?? clue.date;
  if (!iso) return null;
  const ageDays = (now - new Date(iso).getTime()) / DAY_MS;
  if (!Number.isFinite(ageDays)) return null;
  return clamp01(Math.pow(0.5, Math.max(0, ageDays) / CLUE_HALF_LIFE_DAYS));
}

function expFlagFor(form: Candidate["attributes"]["form"]): number {
  switch (form) {
    case "experience":
      return 1;
    case "object":
      return 0;
    case "handmade":
      return 0.4;
    case "consumable":
      return 0.3;
    case "bundle":
      return 0.5;
  }
}

const MEANINGFUL_CATEGORIES = new Set(["nostalgia", "identity", "someday", "spark"]);

export function profileCompleteness(profile: Profile, confirmedClueCount: number): number {
  const { world, taste, relationshipContext, budget } = profile;
  const checks = [
    budget.total > 0,
    world.hobbies.length > 0,
    world.newInterests.length > 0 || world.lifeChanges.length > 0,
    taste.colours.length > 0 || taste.materials.length > 0 || taste.styles.length > 0,
    relationshipContext.sharedMemories.length > 0 || relationshipContext.insideJokes.length > 0,
    relationshipContext.antiGifts.length > 0,
    confirmedClueCount > 0,
  ];
  return checks.filter(Boolean).length / checks.length;
}

function includesAny(haystack: string, needles: string[]): boolean {
  const h = haystack.toLowerCase();
  return needles.some((n) => n.trim().length > 1 && h.includes(n.toLowerCase().trim()));
}

export function urgencyFor(daysUntil: number | null): OccasionReadiness["urgency"] {
  if (daysUntil === null) return "relaxed";
  if (daysUntil < 0) return "passed";
  if (daysUntil <= 3) return "urgent";
  if (daysUntil <= 10) return "soon";
  return "relaxed";
}

/**
 * Presentability-vs-fulfillment timing model. Splits "can the giver present
 * something meaningful on the day" (a booking, voucher, receipt, or plan) from
 * "does the full gift have to be completed by the day". Experiences and other
 * bookable/plannable gifts are never blocked just because the experience itself
 * happens later; only a physical/custom/shipped item whose prep/delivery runs
 * MUCH longer than the days left is hard-vetoed.
 */
export function assessTiming(
  form: GiftForm,
  deliveryDays: number,
  daysUntilOccasion: number | null,
): TimingAssessment {
  const dd = Math.max(0, Math.round(deliveryDays));
  // Experiences, classes, workshops, walks, appointments, digital/vouchers/plans
  // — presentable as a booking or voucher now; the experience can follow later.
  const presentable = form === "experience";
  const lo = Math.max(1, dd - 1);
  const hi = Math.max(lo + 1, dd + 1);
  const range = `${lo}–${hi} days`;
  const estBooking = `Estimated prep/booking: ${range}`;
  const estDelivery = `Estimated delivery/prep: ${range}`;

  // No occasion date → no timing pressure at all.
  if (daysUntilOccasion === null) {
    return { state: "ready", label: "Ready before the day", hardVeto: false, timeFit: 1 };
  }

  const d = daysUntilOccasion;
  const slack = d - dd; // positive = buffer before the day

  if (presentable) {
    if (slack >= 2) {
      return {
        state: "ready",
        label: "Ready before the day",
        estimate: estBooking,
        hardVeto: false,
        timeFit: 1,
      };
    }
    if (slack >= 0) {
      return {
        state: "tight",
        label: "Tight — check availability",
        estimate: "Check provider availability",
        hardVeto: false,
        timeFit: 0.9,
      };
    }
    // Booking lead exceeds the days left — still perfectly giftable as a plan/voucher.
    return {
      state: "voucher",
      label: "Best as a voucher or plan",
      note: "Present this as a booking/voucher now; the experience can happen after the occasion.",
      estimate: "Check provider availability",
      hardVeto: false,
      timeFit: 0.8,
    };
  }

  // Physical / custom / shipped item — the item itself normally needs to arrive.
  if (slack >= 2) {
    return {
      state: "ready",
      label: "Ready before the day",
      estimate: estDelivery,
      hardVeto: false,
      timeFit: 1,
    };
  }
  if (slack >= 0) {
    return {
      state: "tight",
      label: "Tight — check availability",
      estimate: estDelivery,
      hardVeto: false,
      timeFit: 0.85,
    };
  }
  // Won't arrive by the day. Hard-veto ONLY when prep/delivery runs much longer
  // than the time left; otherwise it can still be gifted as a receipt/photo/plan.
  const muchLonger = dd >= 2 * Math.max(d, 0) + 2 && dd - d >= 4;
  if (muchLonger) {
    return {
      state: "voucher",
      label: "Best as a voucher or plan",
      estimate: estDelivery,
      hardVeto: true,
      timeFit: 0.2,
    };
  }
  return {
    state: "voucher",
    label: "Best as a voucher or plan",
    note: "Present a receipt or photo now; the item can arrive shortly after.",
    estimate: estDelivery,
    hardVeto: false,
    timeFit: 0.6,
  };
}

function countryNameForRegion(region: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(region) || region;
  } catch {
    return region;
  }
}

/**
 * Build a single, candidate-specific Google search link — the gift itself
 * (never scraped, never fabricated stock), plus the recipient's city (only
 * when known — never a placeholder) for experiences, plus their country.
 */
/**
 * Placeholder city text a model sometimes emits in searchTerms
 * (e.g. "film lab [your city]"). Matches bracketed "…city…" and the phrases
 * "your city [name]" / "city name" — never a bare "city" (keeps "old-city walk").
 */
const PLACEHOLDER_CITY = /\[[^\]]*\bcity\b[^\]]*\]|\{[^}]*\bcity\b[^}]*\}|<[^>]*\bcity\b[^>]*>|\byour\s+city(?:\s+name)?\b|\bcity\s+name\b/gi;

export function buildMerchantLinks(
  searchTerms: string[],
  region: string,
  form: GiftForm,
  deliveryLocation?: string,
): MerchantLink[] {
  const rawBase = searchTerms.join(" ").trim().replace(/\s+/g, " ") || "gift";
  const strippedBase = rawBase.replace(PLACEHOLDER_CITY, " ").replace(/\s+/g, " ").trim();
  // Query referenced a city placeholder → substitute the real city (if known).
  const hadCityPlaceholder = strippedBase !== rawBase;
  const base = strippedBase || "gift";
  const city = deliveryLocation?.trim();
  const loc = form === "experience" || hadCityPlaceholder ? city : undefined;
  const country = region ? countryNameForRegion(region) : "";
  const query = [base, loc, country].filter(Boolean).join(" ");
  const q = encodeURIComponent(query);
  return [{ label: "Search on Google", url: `https://www.google.com/search?q=${q}` }];
}

/** Hard/soft vetoes computed before scoring. Vetoed candidates still render. */
function computeVetoes(candidate: Candidate, ctx: ScoreContext, timing: TimingAssessment): Veto[] {
  const vetoes: Veto[] = [];
  const a = candidate.attributes;
  const { profile } = ctx;
  const supportingSet = new Set(candidate.supportingClueIds);
  const contradictingSet = new Set(candidate.contradictingClueIds);

  const existingClueMatch = ctx.confirmedClues.some(
    (c) => c.category === "existing" && (supportingSet.has(c.id) || contradictingSet.has(c.id)),
  );
  if (existingClueMatch || includesAny(candidate.concept, profile.relationshipContext.alreadyOwned)) {
    vetoes.push({ code: "already-owned", label: "They likely already own this", hard: true });
  }

  const antiGiftClue = ctx.confirmedClues.some(
    (c) => c.category === "anti-gift" && contradictingSet.has(c.id),
  );
  if (antiGiftClue || includesAny(candidate.concept, profile.relationshipContext.antiGifts)) {
    vetoes.push({ code: "anti-gift", label: "Matches an explicit anti-gift", hard: true });
  }

  if (a.estimatedCostMin > ctx.budgetRemaining) {
    vetoes.push({ code: "over-budget", label: "Starts above the remaining budget", hard: true });
  }

  // Timing hard-veto ONLY for a clearly-late physical/custom/shipped item.
  // Experiences and other presentable gifts flow through the graded timing states.
  if (timing.hardVeto) {
    vetoes.push({ code: "cannot-arrive", label: "Likely too late to arrive", hard: true });
  }

  if (a.requiresSize && profile.taste.sizes.length === 0) {
    vetoes.push({ code: "unknown-size", label: "Needs a size you haven't entered", hard: true });
  }

  if (a.requiresCompat) {
    vetoes.push({ code: "unknown-compat", label: "Compatibility is unconfirmed", hard: false });
  }

  const ceiling = INTIMACY_CEILING[ctx.relationship] ?? DEFAULT_INTIMACY_CEILING;
  if (a.intimacyLevel > ceiling) {
    vetoes.push({
      code: "relationship-inappropriate",
      label: "Too intimate for this relationship",
      hard: true,
    });
  }

  if (a.basedOnSensitiveInference) {
    vetoes.push({
      code: "sensitive-inference",
      label: "Relies mainly on a sensitive assumption",
      hard: true,
    });
  }

  const d = profile.dispositions;
  const clutterBurden = a.clutterFootprint > 0.6 && d.clutterTolerance / 100 < 0.4;
  const maintBurden = a.maintenanceLoad > 0.6 && d.maintenanceTolerance / 100 < 0.4;
  const schedBurden = a.schedulingLoad > 0.6 && d.schedulingFlexibility / 100 < 0.3;
  if (clutterBurden || maintBurden || schedBurden) {
    const which = clutterBurden ? "clutter" : maintBurden ? "upkeep" : "scheduling";
    vetoes.push({ code: "known-burden", label: `Creates a known ${which} burden`, hard: false });
  }

  const now = ctx.now ?? Date.now();
  const contradictsRecent = ctx.confirmedClues.some((c) => {
    if (!contradictingSet.has(c.id)) return false;
    if (c.confidence < 0.6) return false;
    const rec = clueRecency(c, now);
    return rec !== null && rec > 0.5;
  });
  if (contradictsRecent) {
    vetoes.push({ code: "contradicts-recent-clue", label: "Contradicts a recent clue", hard: true });
  }

  return vetoes;
}

export function scoreCandidate(candidate: Candidate, ctx: ScoreContext): ScoreResult {
  const now = ctx.now ?? Date.now();
  const a = candidate.attributes;
  const d = ctx.profile.dispositions;
  const costMid = (a.estimatedCostMin + a.estimatedCostMax) / 2;

  const supporting = ctx.confirmedClues.filter((c) => candidate.supportingClueIds.includes(c.id));

  // evidence (20%)
  const evidence = clamp01(supporting.reduce((s, c) => s + c.confidence, 0) / 2);

  // styleMatch (15%)
  const experiencePref = d.objectExperience / 100;
  const showcasePref = 1 - d.showcasePrivate / 100;
  const luxuryLove = d.luxuryComfort / 100;
  const luxSignal = clamp01(costMid / Math.max(ctx.budgetRemaining, 1));
  const styleMatch = mean([
    1 - Math.abs(expFlagFor(a.form) - experiencePref),
    1 - Math.abs(a.displayability - showcasePref),
    1 - Math.abs(luxSignal - luxuryLove),
  ]);

  // relevance (10%)
  const recencies = supporting.map((c) => clueRecency(c, now)).filter((r): r is number => r !== null);
  const relevance = recencies.length ? mean(recencies) : 0.35;

  // use (15%)
  const use = clamp01(a.likelyUse);

  // meaning (15%)
  const hasMeaningfulClue = supporting.some((c) => MEANINGFUL_CATEGORIES.has(c.category)) ? 1 : 0;
  const meaning = clamp01(0.6 * a.personalMeaningPotential + 0.4 * hasMeaningfulClue);

  // budget & logistics (10%)
  const budgetFit =
    costMid <= ctx.budgetRemaining
      ? 1
      : clamp01(1 - (costMid - ctx.budgetRemaining) / Math.max(ctx.budgetRemaining, 1));
  const timing = assessTiming(a.form, a.deliveryDays, ctx.daysUntilOccasion);
  const timeFit = timing.timeFit;
  const budgetLogistics = mean([budgetFit, timeFit]);

  // novelty (10%)
  const novelty = clamp01(a.noveltyForRecipient);

  // info confidence (5%)
  const meanClueConf = ctx.confirmedClues.length ? mean(ctx.confirmedClues.map((c) => c.confidence)) : 0;
  const completeness = profileCompleteness(ctx.profile, ctx.confirmedClues.length);
  const infoConfidence = clamp01(completeness * (0.5 + 0.5 * meanClueConf));

  const subscores: ScoreSubscores = {
    evidence,
    styleMatch,
    relevance,
    use,
    meaning,
    budgetLogistics,
    novelty,
    infoConfidence,
  };

  const rawFit =
    100 *
    (WEIGHTS.evidence * evidence +
      WEIGHTS.styleMatch * styleMatch +
      WEIGHTS.relevance * relevance +
      WEIGHTS.use * use +
      WEIGHTS.meaning * meaning +
      WEIGHTS.budgetLogistics * budgetLogistics +
      WEIGHTS.novelty * novelty +
      WEIGHTS.infoConfidence * infoConfidence);

  const vetoes = computeVetoes(candidate, ctx, timing);
  const hardVeto = vetoes.some((v) => v.hard);
  const fit = hardVeto ? 0 : Math.round(rawFit);

  // Confidence — computed separately from fit, and from THIS candidate's own
  // supporting clues (quantity, quality, agreement, recency) so it genuinely
  // varies between candidates instead of defaulting to one number.
  const supConfidences = supporting.map((c) => c.confidence);
  const quantity = clamp01(supporting.length / 3);
  const quality = supConfidences.length ? mean(supConfidences) : 0;
  const supRecencies = supporting
    .map((c) => clueRecency(c, now))
    .filter((r): r is number => r !== null);
  const supRecency = supRecencies.length ? mean(supRecencies) : 0.4;
  const distinctCats = new Set(supporting.map((c) => c.category)).size;
  const agreement =
    supporting.length >= 2 ? clamp01(0.55 + 0.15 * (distinctCats - 1)) : supporting.length === 1 ? 0.4 : 0.12;
  const contradictionPenalty = clamp01(candidate.contradictingClueIds.length / 2) * 0.3;
  const confidence = Math.round(
    clamp01(0.4 * quantity + 0.3 * quality + 0.15 * agreement + 0.15 * supRecency - contradictionPenalty) * 100,
  );

  const confidenceReason = explainConfidence(
    supporting.length,
    distinctCats,
    quality,
    candidate.contradictingClueIds.length,
  );
  const fitReason = explainFit({ use, meaning, styleMatch, novelty, evidence }, vetoes, budgetFit < 1, timing);

  return {
    fit,
    confidence,
    fitReason,
    confidenceReason,
    subscores,
    vetoes,
    budgetRemaining: ctx.budgetRemaining,
    withinBudget: a.estimatedCostMin <= ctx.budgetRemaining,
    arrivesInTime: ctx.daysUntilOccasion === null || a.deliveryDays <= ctx.daysUntilOccasion,
    timing,
    merchantLinks: buildMerchantLinks(candidate.searchTerms, ctx.region, a.form, ctx.deliveryLocation),
    urgency: urgencyFor(ctx.daysUntilOccasion),
  };
}

function explainConfidence(count: number, distinctCats: number, quality: number, contradictions: number): string {
  if (count === 0) return "No confirmed clue directly backs this yet — treat it as a hunch.";
  const base =
    count === 1
      ? "Rests on a single confirmed clue"
      : `Backed by ${count} confirmed clues${distinctCats > 1 ? " that agree from different angles" : ""}`;
  const qual = quality >= 0.75 ? ", stated with confidence" : quality < 0.5 ? ", though they're tentative" : "";
  const contra = contradictions > 0 ? " — but a clue works against it" : "";
  return `${base}${qual}${contra}.`;
}

function explainFit(
  s: { use: number; meaning: number; styleMatch: number; novelty: number; evidence: number },
  vetoes: Veto[],
  overBudget: boolean,
  timing: TimingAssessment,
): string {
  const hard = vetoes.find((v) => v.hard);
  if (hard) return `Ruled out — ${hard.label.toLowerCase()}.`;
  const factors: { label: string; v: number }[] = [
    { label: "how much they'd actually use it", v: s.use },
    { label: "personal meaning", v: s.meaning },
    { label: "fit with their taste", v: s.styleMatch },
    { label: "how fresh it is for them", v: s.novelty },
    { label: "the evidence behind it", v: s.evidence },
  ];
  const top = factors.reduce((a, b) => (b.v > a.v ? b : a));
  const low = factors.reduce((a, b) => (b.v < a.v ? b : a));
  let reason = `Strong on ${top.label}`;
  if (low.v < 0.45) reason += `; weaker on ${low.label}`;
  reason += ".";
  if (overBudget) reason += " Runs past the budget.";
  else if (timing.state === "tight") reason += " Timing may be tight — check availability.";
  else if (timing.state === "voucher") reason += " Best given as a voucher or plan.";
  return reason;
}

export function daysUntil(dateISO: string, now = Date.now()): number {
  return Math.ceil((new Date(dateISO).getTime() - now) / DAY_MS);
}

export function computeReadiness(
  occasion: Occasion,
  confirmedClueCount: number,
  now = Date.now(),
): OccasionReadiness {
  const dRemaining = daysUntil(occasion.date, now);
  const readiness: OccasionReadiness["readiness"] =
    confirmedClueCount >= 4 ? "ready" : confirmedClueCount >= 1 ? "forming" : "empty";
  return {
    daysRemaining: dRemaining,
    readiness,
    urgency: urgencyFor(dRemaining),
    savedCount: occasion.savedCandidateIds.length,
  };
}
