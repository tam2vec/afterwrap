// Deterministic Regret Test. Actively tries to disprove a candidate from its
// attributes + profile + timing. Pure and AI-free; AI may enrich the prose but
// the challenges and verdict are computed here so the app works offline.

import type { Candidate, RegretChallenge, RegretTest } from "../types.js";
import { assessTiming, type ScoreContext } from "./engine.js";

function sev(x: number): "low" | "medium" | "high" {
  return x >= 0.66 ? "high" : x >= 0.4 ? "medium" : "low";
}

export function runRegretTest(candidate: Candidate, ctx: ScoreContext): RegretTest {
  const a = candidate.attributes;
  const d = ctx.profile.dispositions;
  const challenges: RegretChallenge[] = [];
  const costMid = (a.estimatedCostMin + a.estimatedCostMax) / 2;

  const clutterExposure = a.clutterFootprint * (1 - d.clutterTolerance / 100);
  if (clutterExposure > 0.35)
    challenges.push({
      dimension: "Clutter",
      caseAgainst: "It takes up space they may not want to give it.",
      severity: sev(clutterExposure),
    });

  const maintExposure = a.maintenanceLoad * (1 - d.maintenanceTolerance / 100);
  if (maintExposure > 0.35)
    challenges.push({
      dimension: "Maintenance",
      caseAgainst: "It needs ongoing upkeep they might resent.",
      severity: sev(maintExposure),
    });

  if (a.spaceRequired > 0.6)
    challenges.push({
      dimension: "Required space",
      caseAgainst: "It needs more room than a small home may have.",
      severity: sev(a.spaceRequired),
    });

  if (a.skillRequired > 0.6)
    challenges.push({
      dimension: "Skill level",
      caseAgainst: "It assumes a skill level they may not have yet.",
      severity: sev(a.skillRequired),
    });

  const schedExposure = a.schedulingLoad * (1 - d.schedulingFlexibility / 100);
  if (schedExposure > 0.35)
    challenges.push({
      dimension: "Scheduling",
      caseAgainst: "It requires coordinating time that may be hard to find.",
      severity: sev(schedExposure),
    });

  if (a.requiresSize && ctx.profile.taste.sizes.length === 0)
    challenges.push({
      dimension: "Size uncertainty",
      caseAgainst: "A size is required but hasn't been confirmed.",
      severity: "high",
    });

  if (a.requiresCompat)
    challenges.push({
      dimension: "Compatibility",
      caseAgainst: "Compatibility with what they own is unconfirmed.",
      severity: "medium",
    });

  if (costMid > ctx.budgetRemaining)
    challenges.push({
      dimension: "Hidden cost",
      caseAgainst: "The realistic cost runs past the remaining budget.",
      severity: sev(Math.min(1, (costMid - ctx.budgetRemaining) / Math.max(ctx.budgetRemaining, 1))),
    });

  const timing = assessTiming(a.form, a.deliveryDays, ctx.daysUntilOccasion);
  if (timing.state !== "ready")
    challenges.push({
      dimension: "Timing",
      caseAgainst: "Timing may be tight — check availability or present it as a voucher/plan.",
      severity: timing.hardVeto ? "high" : "medium",
    });

  if (a.noveltyForRecipient < 0.4)
    challenges.push({
      dimension: "Duplicate risk",
      caseAgainst: "They may already have something like it.",
      severity: sev(1 - a.noveltyForRecipient),
    });

  if (a.longevity < 0.35)
    challenges.push({
      dimension: "Short-lived novelty",
      caseAgainst: "The appeal may fade quickly after the first weeks.",
      severity: sev(1 - a.longevity),
    });

  if (ctx.confirmedClues.filter((c) => candidate.supportingClueIds.includes(c.id)).length === 0)
    challenges.push({
      dimension: "Weak evidence",
      caseAgainst: "No confirmed clue directly supports this idea yet.",
      severity: "high",
    });

  if (a.basedOnSensitiveInference)
    challenges.push({
      dimension: "Giver bias",
      caseAgainst: "It leans on an assumption rather than confirmed evidence.",
      severity: "high",
    });

  const caseFor: string[] = [];
  if (a.personalMeaningPotential >= 0.6) caseFor.push("It carries real personal meaning.");
  if (a.memoryDurability >= 0.6) caseFor.push("It creates a memory likely to last.");
  if (a.clutterFootprint <= 0.2) caseFor.push("It adds little to no clutter.");
  if (candidate.whyWorks) caseFor.push(candidate.whyWorks);
  if (caseFor.length === 0) caseFor.push("It fits within budget and timing.");

  const highs = challenges.filter((c) => c.severity === "high").length;
  const mediums = challenges.filter((c) => c.severity === "medium").length;
  const verdict: RegretTest["verdict"] =
    highs >= 1 ? "reconsider" : mediums >= 2 ? "proceed-with-care" : "clear";

  return { candidateId: candidate.id, concept: candidate.concept, challenges, caseFor, verdict };
}
