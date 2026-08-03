// Renderer-side display metadata for clue categories, strategies, and profile
// options. Runtime constants stay on the renderer side; the backend owns the
// string-literal unions in types.ts.

import {
  Ban,
  CheckCircle2,
  Clock,
  Gem,
  Hammer,
  Heart,
  MessageCircle,
  Package,
  Palette,
  RefreshCw,
  Rocket,
  Sparkles,
  Star,
  Ticket,
  TriangleAlert,
  UserRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import type { ClueCategory, OccasionType, RejectionReason, StrategyType } from "@main/services/types";

type BadgeColor = "primary" | "secondary" | "blue" | "green" | "yellow" | "orange" | "red" | "purple" | "magenta";

// Plain-language, human labels. `blurb` doubles as the example/tooltip.
export const CLUE_META: Record<ClueCategory, { label: string; color: BadgeColor; icon: LucideIcon; blurb: string }> = {
  spark: { label: "Interest", color: "yellow", icon: Sparkles, blurb: "e.g. recently started film photography" },
  style: { label: "Taste & aesthetic", color: "green", icon: Palette, blurb: "e.g. loves muted, minimalist design" },
  "anti-gift": { label: "Avoid", color: "red", icon: Ban, blurb: "e.g. dislikes clutter or knick-knacks" },
  existing: { label: "Already owns or has tried", color: "secondary", icon: Package, blurb: "e.g. already has a camera" },
  someday: { label: "Promise or someday", color: "blue", icon: Clock, blurb: "e.g. you keep meaning to explore the old city" },
  friction: { label: "Effort or upkeep", color: "orange", icon: TriangleAlert, blurb: "e.g. avoids high-maintenance things, or needs a replacement" },
  nostalgia: { label: "Memory", color: "magenta", icon: Heart, blurb: "e.g. a shared trip or inside story" },
  identity: { label: "Recent change", color: "purple", icon: UserRound, blurb: "e.g. new job, moved home, a new chapter" },
  practical: { label: "Everyday & lifestyle", color: "secondary", icon: Wrench, blurb: "e.g. free Sunday mornings; small apartment" },
  "past-reaction": { label: "Past gift reaction", color: "green", icon: MessageCircle, blurb: "e.g. loved the concert gift" },
};

// Order used in classification pickers — most common first.
export const CLUE_PICKER_ORDER: ClueCategory[] = [
  "spark",
  "style",
  "practical",
  "someday",
  "friction",
  "existing",
  "anti-gift",
  "nostalgia",
  "identity",
  "past-reaction",
];

export const CLUE_CATEGORIES = Object.keys(CLUE_META) as ClueCategory[];

export const STRATEGY_META: Record<StrategyType, { label: string; icon: LucideIcon }> = {
  upgrade: { label: "Upgrade", icon: RefreshCw },
  enable: { label: "Enable", icon: Rocket },
  remember: { label: "Remember", icon: Heart },
  complete: { label: "Complete", icon: CheckCircle2 },
  experience: { label: "Experience", icon: Ticket },
  replace: { label: "Replace", icon: RefreshCw },
  handmade: { label: "Handmade", icon: Hammer },
  fandom: { label: "Fandom", icon: Star },
  indulgence: { label: "Indulgence", icon: Gem },
  bundle: { label: "Bundle", icon: Package },
};

export const RELATIONSHIP_OPTIONS: { value: string; label: string }[] = [
  { value: "partner", label: "Partner" },
  { value: "spouse", label: "Spouse" },
  { value: "close-friend", label: "Close friend" },
  { value: "friend", label: "Friend" },
  { value: "parent", label: "Parent" },
  { value: "sibling", label: "Sibling" },
  { value: "family", label: "Family" },
  { value: "colleague", label: "Colleague" },
  { value: "acquaintance", label: "Acquaintance" },
];

export const OCCASION_OPTIONS: { value: OccasionType; label: string }[] = [
  { value: "birthday", label: "Birthday" },
  { value: "anniversary", label: "Anniversary" },
  { value: "wedding", label: "Wedding" },
  { value: "graduation", label: "Graduation" },
  { value: "housewarming", label: "Housewarming" },
  { value: "farewell", label: "Farewell" },
  { value: "festival", label: "Festival" },
  { value: "custom", label: "Other occasion" },
];

export const REJECTION_REASONS: { value: RejectionReason; label: string }[] = [
  { value: "already-owns", label: "Already owns it" },
  { value: "too-generic", label: "Too generic" },
  { value: "wrong-style", label: "Wrong style" },
  { value: "wrong-version", label: "Wrong version" },
  { value: "too-expensive", label: "Too expensive" },
  { value: "too-cheap", label: "Too cheap" },
  { value: "creates-clutter", label: "Creates clutter" },
  { value: "too-much-maintenance", label: "Too much maintenance" },
  { value: "too-intimate", label: "Too intimate" },
  { value: "not-personal-enough", label: "Not personal enough" },
  { value: "difficult-to-deliver", label: "Difficult to deliver" },
  { value: "bad-timing", label: "Bad timing" },
  { value: "prefer-choosing-themselves", label: "They'd rather choose it themselves" },
  { value: "good-category-wrong-execution", label: "Right idea, wrong execution" },
  { value: "other", label: "Other" },
];

// Profile disposition spectra: [leftPole, rightPole] shown under a 0-100 slider.
export const DISPOSITION_SPECTRA: { key: string; left: string; right: string; label: string }[] = [
  { key: "practicalSentimental", label: "Practical ↔ Sentimental", left: "Practical", right: "Sentimental" },
  { key: "objectExperience", label: "Object ↔ Experience", left: "Object", right: "Experience" },
  { key: "showcasePrivate", label: "Showcase ↔ Private", left: "Showcase", right: "Private" },
  { key: "handmadeOpenness", label: "Openness to handmade", left: "Not for them", right: "Loves it" },
  { key: "surprisePref", label: "Surprise preference", left: "No surprises", right: "Loves surprise" },
  { key: "luxuryComfort", label: "Comfort with luxury", left: "Modest", right: "Loves luxury" },
  { key: "clutterTolerance", label: "Clutter tolerance", left: "Hates clutter", right: "Doesn't mind" },
  { key: "maintenanceTolerance", label: "Maintenance tolerance", left: "Avoids upkeep", right: "Doesn't mind" },
  { key: "schedulingFlexibility", label: "Scheduling flexibility", left: "Rigid", right: "Flexible" },
];
