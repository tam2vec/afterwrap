// Deterministic scoring weights and tuning constants. Kept in one place so the
// engine stays pure and tests can tune without touching logic.

export const WEIGHTS = {
  evidence: 0.2,
  styleMatch: 0.15,
  relevance: 0.1,
  use: 0.15,
  meaning: 0.15,
  budgetLogistics: 0.1,
  novelty: 0.1,
  infoConfidence: 0.05,
} as const;

// Intimacy ceilings by relationship (candidate.intimacyLevel above this vetoes).
export const INTIMACY_CEILING: Record<string, number> = {
  acquaintance: 0.3,
  colleague: 0.35,
  friend: 0.6,
  "close-friend": 0.85,
  family: 0.85,
  parent: 0.85,
  sibling: 0.85,
  partner: 1,
  spouse: 1,
};

export const DEFAULT_INTIMACY_CEILING = 0.8;

// Clue relevance half-life in days (older clues decay unless refreshed).
export const CLUE_HALF_LIFE_DAYS = 240;
