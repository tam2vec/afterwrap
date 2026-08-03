// Adaptive-interview question set and breadth assessment. Pure and React-free so
// both the InterviewPanel and the deterministic regression test can import it
// (types are erased at runtime, so the node test needs no @main resolution).
//
// Every question targets a DISTINCT information goal and maps to a UNIQUE clue
// category. Because the panel skips a question only when its category is already
// covered, unique categories guarantee two different goals never collapse into
// one — which is what made the interview feel repetitive and stop too early.

import type { ClueCategory } from "@main/services/types";

export type Dimension = "interest" | "lifestyle" | "relationship" | "values" | "boundary";

export interface InterviewQuestion {
  id: string;
  goal: string; // the distinct information goal — one per question
  dimension: Dimension;
  category: ClueCategory; // unique across the set
  base: string;
  short: string;
  options: string[];
}

export const INTERVIEW_QUESTIONS: InterviewQuestion[] = [
  {
    id: "recent-interest",
    goal: "current-interest",
    dimension: "interest",
    category: "spark",
    base: "What's caught their attention recently — even something they've only mentioned once?",
    short: "Recent interest",
    options: ["A new hobby", "A show or book", "A place or trip", "A skill or tool"],
  },
  {
    id: "free-afternoon",
    goal: "free-time",
    dimension: "interest",
    category: "practical",
    base: "What do they choose to do when they unexpectedly get a free afternoon?",
    short: "Free afternoon",
    options: ["Get outdoors", "Make something", "Watch or read", "See people", "Rest at home"],
  },
  {
    id: "want-to-try",
    goal: "curiosity",
    dimension: "interest",
    category: "someday",
    base: "Is there something they keep saying they'll learn, visit, fix, or restart?",
    short: "Keeps meaning to",
    options: ["Learn a skill", "Visit somewhere", "Restart an old hobby", "Finish a project"],
  },
  {
    id: "repeated-frustration",
    goal: "friction",
    dimension: "lifestyle",
    category: "friction",
    base: "What's a small inconvenience they complain about repeatedly?",
    short: "Repeated hassle",
    options: ["A worn-out thing", "Not enough time", "The commute", "Everyday clutter"],
  },
  {
    id: "what-lands",
    goal: "gift-values",
    dimension: "values",
    category: "past-reaction",
    base: "When a gift really lands for them, what usually makes it work?",
    short: "What makes a gift land",
    options: ["Genuinely useful", "An experience", "Funny", "Sentimental", "High quality", "A surprise"],
  },
  {
    id: "display-private",
    goal: "display-preference",
    dimension: "values",
    category: "style",
    base: "Do they like putting meaningful things on display, or keep them private?",
    short: "Display vs private",
    options: ["Loves displaying", "Keeps it private"],
  },
  {
    id: "shared-story",
    goal: "shared-memory",
    dimension: "relationship",
    category: "nostalgia",
    base: "What shared story, joke, or unfinished plan feels especially like the two of you?",
    short: "Shared story",
    options: ["A trip we took", "An inside joke", "A song or film", "A plan we never did"],
  },
  {
    id: "recent-change",
    goal: "life-change",
    dimension: "relationship",
    category: "identity",
    base: "Has anything changed in their life lately — a move, a new job, a new chapter?",
    short: "Recent change",
    options: ["New job", "Moved home", "New relationship", "New chapter"],
  },
  {
    id: "already-own",
    goal: "already-owned",
    dimension: "boundary",
    category: "existing",
    base: "Is there something they already own or have tried, so you don't double up?",
    short: "Already has",
    options: ["Already has the gear", "Tried it already", "Not that I know of"],
  },
  {
    id: "wont-want",
    goal: "boundary",
    dimension: "boundary",
    category: "anti-gift",
    base: "Anything they definitely wouldn't want, or a line not to cross?",
    short: "Wouldn't want",
    options: ["No more clutter", "Nothing to maintain", "Avoid a topic", "Nothing off-limits"],
  },
];

// Which clue categories evidence each breadth dimension. Kept separate from a
// question's own category so readiness reflects real confirmed-clue coverage.
const INTEREST_AXIS_CATS: ClueCategory[] = ["spark", "someday", "past-reaction"];
const LIFESTYLE_CATS: ClueCategory[] = ["practical", "friction", "style"];
const RELATIONSHIP_CATS: ClueCategory[] = ["nostalgia", "identity"];

export interface Breadth {
  interestAxes: number;
  hasLifestyle: boolean;
  hasRelationship: boolean;
  ready: boolean;
  missing: string[];
}

// Enough breadth to recommend confidently = two different interest/curiosity
// axes, plus one lifestyle clue and one relationship/personal clue. Below that we
// say what's still missing rather than implying the recommendations are solid.
export function assessBreadth(categories: ClueCategory[]): Breadth {
  const set = new Set(categories);
  const interestAxes = INTEREST_AXIS_CATS.filter((c) => set.has(c)).length;
  const hasLifestyle = LIFESTYLE_CATS.some((c) => set.has(c));
  const hasRelationship = RELATIONSHIP_CATS.some((c) => set.has(c));
  const missing: string[] = [];
  if (interestAxes < 2) {
    missing.push(
      interestAxes === 0
        ? "what they're into or how they spend a free afternoon"
        : "a second interest or something they're curious about",
    );
  }
  if (!hasLifestyle) missing.push("how they live day-to-day — a repeated frustration or a space/time constraint");
  if (!hasRelationship) missing.push("something personal — a shared memory or a recent life change");
  return { interestAxes, hasLifestyle, hasRelationship, ready: missing.length === 0, missing };
}
