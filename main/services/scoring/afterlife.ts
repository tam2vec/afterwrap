// Deterministic Gift Afterlife forecast. Estimates how a gift ages across four
// timepoints from candidate attributes + profile tolerances + editable
// assumptions. Pure and AI-free — the AI may add narration on top, but every
// metric and the winner are computed here so assumptions can recompute live.
//
// Each assumption has a clear, visible, deterministic effect:
//   • smallSpace     → amplifies clutter/space risk (worse for bulky objects)
//   • busySchedule   → amplifies scheduling burden AND abandonment for anything
//                      that needs planning (experiences, appointments)
//   • lovesDisplaying→ for displayable gifts: raises opening delight, memory and
//                      meaning, and REDUCES clutter risk (a loved display piece
//                      isn't clutter to them)
//   • budgetFlexible → removes the "overspend" drag that otherwise erodes meaning
//                      and adds an overspend risk for gifts pricey vs the budget

import type {
  AfterlifeAssumptions,
  AfterlifeComparison,
  AfterlifeForecast,
  AfterlifeMetrics,
  AfterlifePointKey,
  Candidate,
  Profile,
} from "../types.js";

const POINTS: AfterlifePointKey[] = ["opening", "twoWeeks", "threeMonths", "oneYear"];

export const DEFAULT_ASSUMPTIONS: AfterlifeAssumptions = {
  smallSpace: false,
  busySchedule: false,
  lovesDisplaying: false,
  budgetFlexible: false,
};

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** Base curves per gift form across [opening, 2wk, 3mo, 1yr]. */
function curve(form: Candidate["attributes"]["form"]) {
  if (form === "experience") {
    return {
      use: [0.2, 0.85, 0.3, 0.12],
      memory: [0.3, 0.6, 0.85, 0.85],
      clutter: [0, 0, 0.02, 0.02],
      abandon: [0.05, 0.1, 0.12, 0.12],
    };
  }
  if (form === "consumable") {
    return {
      use: [0.4, 0.8, 0.2, 0.05],
      memory: [0.3, 0.35, 0.25, 0.15],
      clutter: [0.05, 0.05, 0.02, 0],
      abandon: [0.05, 0.1, 0.2, 0.2],
    };
  }
  // object / handmade / bundle behave object-like for aging
  return {
    use: [0.3, 0.7, 0.55, 0.45],
    memory: [0.3, 0.32, 0.28, 0.24],
    clutter: [0.1, 0.35, 0.55, 0.65],
    abandon: [0.05, 0.2, 0.45, 0.6],
  };
}

/** How much this gift strains the budget (0 when comfortably affordable, or when
 *  the giver marks budget flexible). Kicks in past ~60% of the remaining budget. */
export function budgetStrain(
  candidate: Candidate,
  assumptions: AfterlifeAssumptions,
  budgetRemaining: number,
): number {
  if (assumptions.budgetFlexible || !Number.isFinite(budgetRemaining) || budgetRemaining <= 0) return 0;
  const costMid = (candidate.attributes.estimatedCostMin + candidate.attributes.estimatedCostMax) / 2;
  const ratio = costMid / budgetRemaining;
  return clamp01(ratio - 0.6);
}

export function computeForecast(
  candidate: Candidate,
  profile: Profile,
  assumptions: AfterlifeAssumptions,
  budgetRemaining = Infinity,
): AfterlifeForecast {
  const a = candidate.attributes;
  const d = profile.dispositions;
  const clutterTol = d.clutterTolerance / 100;
  const maintTol = d.maintenanceTolerance / 100;
  const schedFlex = d.schedulingFlexibility / 100;
  const base = curve(a.form);

  const spaceMult = assumptions.smallSpace ? 1.35 : 1;
  const schedMult = assumptions.busySchedule ? 1.4 : 1;
  const busyAbandon = assumptions.busySchedule ? 0.25 * a.schedulingLoad : 0;
  const displayLove = assumptions.lovesDisplaying ? a.displayability : 0;
  const strain = budgetStrain(candidate, assumptions, budgetRemaining);

  const points = {} as Record<AfterlifePointKey, AfterlifeMetrics>;

  POINTS.forEach((key, i) => {
    const openingDelight = clamp01(
      (i === 0 ? 1 : 0.75 - i * 0.12) * (0.5 * a.noveltyForRecipient + 0.3 * a.displayability + 0.2) +
        0.12 * displayLove,
    );
    const useFrequency = clamp01(base.use[i] * (0.5 + 0.5 * a.likelyUse) * a.longevity + (i === 0 ? 0.1 : 0));
    const memoryValue = clamp01(base.memory[i] * (0.5 + 0.5 * a.memoryDurability) + 0.18 * displayLove);
    // Overspend erodes felt meaning, more so as the novelty of the price fades.
    const strainDrag = 1 - 0.3 * strain * (i >= 2 ? 1 : 0.5);
    const personalMeaning = clamp01(
      (a.personalMeaningPotential * (i >= 2 ? 1 : 0.75) + 0.12 * displayLove) * strainDrag,
    );
    // A loved display piece feels far less like clutter.
    const clutterRisk = clamp01(
      base.clutter[i] * a.clutterFootprint * (1 - clutterTol) * spaceMult * (1 - 0.55 * displayLove),
    );
    const maintenanceBurden = clamp01(a.maintenanceLoad * (1 - maintTol) * (i === 0 ? 0.4 : 1));
    const schedulingBurden = clamp01(a.schedulingLoad * (1 - schedFlex) * schedMult * (i <= 1 ? 1 : 0.4));
    const abandonmentRisk = clamp01(
      base.abandon[i] * (0.4 + 0.6 * a.skillRequired) * (1 - a.likelyUse) +
        0.3 * a.skillRequired * (i >= 2 ? 1 : 0) +
        busyAbandon * (i >= 1 ? 1 : 0),
    );
    const duplicateRisk = clamp01((1 - a.noveltyForRecipient) * (0.4 + 0.15 * i));
    const relationshipFit = clamp01(1 - Math.max(0, a.intimacyLevel - 0.6));
    const forecastConfidence = clamp01(0.75 - i * 0.12);

    points[key] = {
      openingDelight,
      useFrequency,
      memoryValue,
      personalMeaning,
      clutterRisk,
      maintenanceBurden,
      schedulingBurden,
      abandonmentRisk,
      duplicateRisk,
      relationshipFit,
      forecastConfidence,
    };
  });

  const y = points.oneYear;
  const afterlifeScore = Math.round(
    clamp01(
      0.3 * y.memoryValue +
        0.3 * y.personalMeaning +
        0.15 * y.useFrequency +
        0.1 * y.relationshipFit -
        0.25 * y.clutterRisk -
        0.2 * y.abandonmentRisk -
        0.1 * y.maintenanceBurden -
        0.1 * y.duplicateRisk -
        0.2 * strain +
        0.4, // baseline lift so scores land in a readable range
    ) * 100,
  );

  const risks: Array<[string, number]> = [
    ["clutter", y.clutterRisk],
    ["maintenance", y.maintenanceBurden],
    ["scheduling", points.twoWeeks.schedulingBurden],
    ["abandonment", y.abandonmentRisk],
    ["duplication", y.duplicateRisk],
    ["overspend", strain],
  ];
  risks.sort((p, q) => q[1] - p[1]);
  const primaryRisk = risks[0][1] > 0.25 ? risks[0][0] : "low overall risk";

  return { candidateId: candidate.id, concept: candidate.concept, points, primaryRisk, afterlifeScore };
}

export function compareAfterlife(
  candidates: Candidate[],
  profile: Profile,
  assumptions: AfterlifeAssumptions,
  budgetRemaining = Infinity,
): AfterlifeComparison {
  const pool = candidates.slice(0, 4);
  const forecasts = pool.map((c) => computeForecast(c, profile, assumptions, budgetRemaining));
  let winnerId: string | null = null;
  let best = -1;
  for (const f of forecasts) {
    if (f.afterlifeScore > best) {
      best = f.afterlifeScore;
      winnerId = f.candidateId;
    }
  }

  const winner = forecasts.find((f) => f.candidateId === winnerId);
  const winnerCandidate = pool.find((c) => c.id === winnerId);
  const winnerReasons: string[] = [];
  if (winner && winnerCandidate) {
    const y = winner.points.oneYear;
    const strain = budgetStrain(winnerCandidate, assumptions, budgetRemaining);
    if (y.memoryValue >= 0.6) winnerReasons.push("the memory is likely to persist a year later");
    if (y.personalMeaning >= 0.6) winnerReasons.push("its personal meaning stays high");
    if (y.clutterRisk <= 0.15) {
      winnerReasons.push(assumptions.smallSpace ? "it won't crowd a small space" : "it adds little clutter");
    }
    if (y.abandonmentRisk <= 0.2) {
      winnerReasons.push(assumptions.busySchedule ? "it survives a busy schedule" : "low risk of being abandoned");
    }
    if (assumptions.lovesDisplaying && winnerCandidate.attributes.displayability >= 0.4) {
      winnerReasons.push("they'll enjoy keeping it on display");
    }
    if (assumptions.budgetFlexible) {
      winnerReasons.push("budget isn't the deciding factor here");
    } else if (strain <= 0.05) {
      winnerReasons.push("the price stays justified over time");
    }
    if (winnerReasons.length === 0) winnerReasons.push("it ages the most gracefully of the options");
  }
  return { assumptions, forecasts, winnerId, winnerReasons };
}
