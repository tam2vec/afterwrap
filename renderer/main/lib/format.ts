// Locale, currency, and date helpers. Region/currency default is detected from
// the Mac's locale on first launch; recipients stay individually editable.

import type { GiftForm } from "@main/services/types";

const REGION_CURRENCY: Record<string, string> = {
  IN: "INR",
  US: "USD",
  GB: "GBP",
  CA: "CAD",
  AU: "AUD",
  DE: "EUR",
  FR: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  IE: "EUR",
  JP: "JPY",
  SG: "SGD",
  AE: "AED",
  BR: "BRL",
  ZA: "ZAR",
  NZ: "NZD",
  CH: "CHF",
  SE: "SEK",
};

export const REGION_CODES: string[] = Object.keys(REGION_CURRENCY);

export function detectRegion(): string {
  try {
    const locale = new Intl.Locale(navigator.language || "en-US");
    const region = locale.maximize().region;
    return region && REGION_CURRENCY[region] ? region : region || "US";
  } catch {
    return "US";
  }
}

export function currencyForRegion(region: string): string {
  return REGION_CURRENCY[region] ?? "USD";
}

export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat(navigator.language || undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

export function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(navigator.language || undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount)}`;
  }
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(navigator.language || undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function daysLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)} days ago`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `in ${days} days`;
}

const LEADING_FILLER = new Set(["a", "an", "the"]);
const TRAILING_FILLER = new Set([
  "a", "an", "the", "for", "with", "to", "of", "and", "or", "that", "which", "in", "on", "at", "from", "by", "as", "is",
]);
const MINOR_WORDS = new Set(["a", "an", "the", "of", "in", "on", "to", "for", "and", "or"]);

// "A nicer version of X" / "something they use for X" wrappers carry no title
// content themselves — the specific detail is in X, so unwrap down to it.
const VERSION_OF_RE = /^an?\s+(nicer|better|upgraded|newer|fancier)\s+version\s+of\s+/i;
const SOMETHING_FOR_RE = /^something\s+(?:they|you)?\s*(?:already\s+)?(?:use|have|need)\s+for\s+(.+)$/i;

// Clause connectors where a long AI-written sentence trails into extra detail —
// cut there so the title is a coherent noun phrase, never a dangling fragment.
const CLAUSE_BREAKS = [
  " designed for ", " that ", " which ", " where ", " who ", " exploring ", " featuring ",
  " so that ", " using ", " with ", " for ", " or ", " and ",
  " through ", " into ", " onto ", " near ", " around ", " during ", " before ", " after ",
  " about ", " across ", " toward ", " towards ", " via ", " over ", " under ", " without ",
];

function toTitleCase(text: string): string {
  return text
    .split(" ")
    .filter(Boolean)
    .map((w, i) => (i > 0 && MINOR_WORDS.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Long AI-written concepts sometimes read as a full sentence — normalize into a short, clean gift-name-style title. */
export function compactTitle(concept: string, maxWords = 7): string {
  if (!concept) return concept;
  let text = concept.trim().replace(/\s+/g, " ");

  const versionMatch = text.match(VERSION_OF_RE);
  if (versionMatch) text = text.slice(versionMatch[0].length);

  const somethingMatch = text.match(SOMETHING_FOR_RE);
  if (somethingMatch) {
    text = `${somethingMatch[1]} upgrade`;
  } else if (LEADING_FILLER.has(text.split(" ")[0]?.toLowerCase())) {
    text = text.split(" ").slice(1).join(" ");
  }

  let cut = -1;
  for (const marker of CLAUSE_BREAKS) {
    const idx = text.toLowerCase().indexOf(marker);
    if (idx <= 0) continue;
    const wordsBefore = text.slice(0, idx).split(" ").filter(Boolean).length;
    if (wordsBefore < 2) continue;
    cut = cut === -1 ? idx : Math.min(cut, idx);
  }
  if (cut > 0) text = text.slice(0, cut).trim().replace(/[,;:]+$/, "");

  let words = text.split(" ").filter(Boolean);
  if (words.length > maxWords) words = words.slice(0, maxWords);
  while (words.length > 2 && TRAILING_FILLER.has(words[words.length - 1]?.toLowerCase())) {
    words.pop();
  }

  // Never leave a dangling, unmatched "(" from a cut-off parenthetical aside.
  let joined = words.join(" ");
  const openCount = (joined.match(/\(/g) || []).length;
  const closeCount = (joined.match(/\)/g) || []).length;
  if (openCount > closeCount) {
    joined = joined.slice(0, joined.lastIndexOf("(")).trim();
    words = joined.split(" ").filter(Boolean);
    while (words.length > 2 && TRAILING_FILLER.has(words[words.length - 1]?.toLowerCase())) {
      words.pop();
    }
  }
  if (words.length === 0) words = concept.trim().split(" ").slice(0, maxWords);

  return toTitleCase(words.join(" "));
}

// Placeholder city text a model sometimes emits into searchTerms (e.g.
// "film lab [your city]"). Matches bracketed "…city…" and the phrases
// "your city [name]" / "city name" — never a bare "city".
const PLACEHOLDER_CITY =
  /\[[^\]]*\bcity\b[^\]]*\]|\{[^}]*\bcity\b[^}]*\}|<[^>]*\bcity\b[^>]*>|\byour\s+city(?:\s+name)?\b|\bcity\s+name\b/gi;

function countryNameForRegion(region: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(region) || region;
  } catch {
    return region;
  }
}

/**
 * Build a single Google search URL for a gift, always using the recipient's
 * CURRENT city (never a placeholder, never a stale/old city). Placeholder city
 * text is stripped; the real city is appended for experiences (and whenever a
 * placeholder was stripped), never duplicated if already present. Returns null
 * when a local experience has no city yet — callers show an "Add city" prompt
 * instead of a bad search. Mirrors the backend `buildMerchantLinks` rules so
 * links stay correct client-side without a paid AI regeneration.
 */
export function buildGoogleSearchUrl(
  searchTerms: string[],
  region: string,
  form: GiftForm,
  city?: string,
): string | null {
  const rawBase = searchTerms.join(" ").trim().replace(/\s+/g, " ") || "gift";
  const strippedBase = rawBase.replace(PLACEHOLDER_CITY, " ").replace(/\s+/g, " ").trim();
  const hadCityPlaceholder = strippedBase !== rawBase;
  const base = strippedBase || "gift";
  const c = city?.trim();
  const wantsCity = form === "experience" || hadCityPlaceholder;
  if (wantsCity && !c) return null; // local experience with no city → let caller offer "Add city"
  // Don't append the city twice if the base already names it.
  const loc = wantsCity && c && !base.toLowerCase().includes(c.toLowerCase()) ? c : undefined;
  const country = region ? countryNameForRegion(region) : "";
  const query = [base, loc, country].filter(Boolean).join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

export function relativeAge(iso?: string): string {
  if (!iso) return "";
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.round(days / 7)}w ago`;
  if (days < 365) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
}
