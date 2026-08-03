// Gift Afterlife — the hero. Compares up to four candidates across opening → two
// weeks → three months → one year. Metrics are deterministic; assumptions edit
// the forecast live. Measured language only (likely / possible / uncertain).

import {
  Badge,
  Button,
  Callout,
  Separator,
  Switch,
  Text,
} from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { Bookmark, Sparkles } from "lucide-react";

import type { AfterlifeAssumptions, AfterlifeComparison, AfterlifeMetrics, AfterlifePointKey } from "@main/services/types";
import { compactTitle } from "../main/lib/format";
import { Meter } from "./meter";

const POINTS: { key: AfterlifePointKey; label: string }[] = [
  { key: "opening", label: "Opening" },
  { key: "twoWeeks", label: "Two weeks" },
  { key: "threeMonths", label: "Three months" },
  { key: "oneYear", label: "One year" },
];

const ASSUMPTIONS: { key: keyof AfterlifeAssumptions; label: string }[] = [
  { key: "smallSpace", label: "Small space" },
  { key: "busySchedule", label: "Busy schedule" },
  { key: "lovesDisplaying", label: "Loves displaying" },
  { key: "budgetFlexible", label: "Budget flexible" },
];

function positiveFor(key: AfterlifePointKey, m: AfterlifeMetrics): number {
  switch (key) {
    case "opening":
      return m.openingDelight;
    case "twoWeeks":
      return m.useFrequency;
    case "threeMonths":
      return (m.useFrequency + m.memoryValue) / 2;
    case "oneYear":
      return (m.memoryValue + m.personalMeaning) / 2;
  }
}

const RISK_LABELS: Record<string, string> = {
  clutter: "Clutter",
  maintenance: "Upkeep",
  scheduling: "Scheduling",
  abandonment: "Fading interest",
  duplication: "Duplication",
  overspend: "Overspend",
};

// Consolidated, scannable risks for one card — elevated risks at the one-year
// horizon, highest first, plus overspend when the backend flagged it as primary.
function scanRisks(f: { points: Record<AfterlifePointKey, AfterlifeMetrics>; primaryRisk: string }): {
  key: string;
  label: string;
  value: number;
}[] {
  const y = f.points.oneYear;
  const raw: Array<[string, number]> = [
    ["clutter", y.clutterRisk],
    ["maintenance", y.maintenanceBurden],
    ["scheduling", Math.max(f.points.twoWeeks.schedulingBurden, y.schedulingBurden)],
    ["abandonment", y.abandonmentRisk],
    ["duplication", y.duplicateRisk],
  ];
  const out = raw
    .filter(([, v]) => v >= 0.35)
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => ({ key, label: RISK_LABELS[key], value }));
  // Overspend has no per-metric value on the client; surface it via primaryRisk.
  if (f.primaryRisk === "overspend" && !out.some((r) => r.key === "overspend")) {
    out.push({ key: "overspend", label: RISK_LABELS.overspend, value: 0.5 });
  }
  return out;
}

// Compact one-line summary from up to two winner reasons — never a paragraph.
function whyAgesBest(reasons: string[]): string {
  const top = reasons.slice(0, 2);
  const joined = top.length === 2 ? `${top[0]}, and ${top[1]}` : (top[0] ?? "it ages gracefully");
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}

function phrase(pos: number): string {
  if (pos >= 0.7) return "likely strong";
  if (pos >= 0.45) return "likely steady";
  if (pos >= 0.25) return "possibly fading";
  return "uncertain";
}

export function AfterlifeTimeline({
  comparison,
  onAssumptionsChange,
  onSaveWinner,
  winnerSaved,
}: {
  comparison: AfterlifeComparison;
  onAssumptionsChange: (next: AfterlifeAssumptions) => void;
  onSaveWinner?: (candidateId: string) => void;
  winnerSaved?: boolean;
}) {
  const { assumptions, forecasts, winnerId, winnerReasons } = comparison;
  const winner = forecasts.find((f) => f.candidateId === winnerId);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Text variant="small" color="secondary">
          Adjust assumptions to see how each gift ages:
        </Text>
        {ASSUMPTIONS.map((a) => (
          <label key={a.key} className="flex items-center gap-2">
            <Switch
              checked={assumptions[a.key]}
              onCheckedChange={(checked) => onAssumptionsChange({ ...assumptions, [a.key]: checked })}
            />
            <Text variant="small">{a.label}</Text>
          </label>
        ))}
      </div>

      {winner ? (
        <Callout color="green" icon={<Sparkles className="size-4" />}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color="green">Best Afterwrap Pick</Badge>
                <Text variant="strong" truncate>
                  {compactTitle(winner.concept)}
                </Text>
              </div>
              <Text variant="mini" color="tertiary" className="mt-2 block uppercase tracking-wide">
                Why this ages best
              </Text>
              <Text variant="small" color="secondary" className="mt-0.5 block">
                {whyAgesBest(winnerReasons)}
              </Text>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="text-right">
                <Text variant="heading2" className="tabular-nums">
                  {winner.afterlifeScore}
                </Text>
                <Text variant="mini" color="tertiary" className="block">
                  afterlife score
                </Text>
              </div>
              {onSaveWinner ? (
                <Button
                  size="small"
                  variant={winnerSaved ? "filled" : "transparent"}
                  onClick={() => onSaveWinner(winner.candidateId)}
                >
                  <Bookmark className="size-3.5" /> {winnerSaved ? "Saved" : "Save winner"}
                </Button>
              ) : null}
            </div>
          </div>
        </Callout>
      ) : null}

      <div className="flex flex-col gap-4">
        {forecasts.map((f) => {
          const isWinner = f.candidateId === winnerId;
          return (
            <div
              key={f.candidateId}
              className={cn(
                "aw-rise rounded-card border p-4",
                isWinner ? "border-[var(--accent)] bg-control-subtle" : "border-separator",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Text variant="strong" truncate>
                      {compactTitle(f.concept)}
                    </Text>
                    {isWinner ? <Badge color="green">Ages best</Badge> : null}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <Text variant="heading2" className="tabular-nums">
                    {f.afterlifeScore}
                  </Text>
                  <Text variant="mini" color="tertiary">
                    afterlife score
                  </Text>
                </div>
              </div>

              <Separator className="my-3" />

              <div className="relative">
                <div className="absolute inset-x-8 top-2 h-px bg-separator" />
                <div className="grid grid-cols-2 gap-y-4 sm:grid-cols-4">
                  {POINTS.map((pt) => {
                    const m = f.points[pt.key];
                    const pos = positiveFor(pt.key, m);
                    return (
                      <div key={pt.key} className="relative flex flex-col items-center gap-2 px-2">
                        <div
                          className={cn(
                            "size-3 rounded-full border-2 bg-[var(--bg)]",
                            isWinner ? "border-[var(--accent)]" : "border-secondary",
                          )}
                        />
                        <Text variant="small-strong">{pt.label}</Text>
                        <Text variant="mini" color="secondary" className="text-center">
                          {phrase(pos)}
                        </Text>
                        <div className="w-full">
                          <Meter value={pos * 100} tone="good" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scannable risk row — clutter · scheduling · upkeep · duplication · fading interest · overspend */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Text variant="mini" color="tertiary" className="uppercase tracking-wide">
                  Watch for
                </Text>
                {(() => {
                  const risks = scanRisks(f);
                  if (risks.length === 0) {
                    return <Badge color="green">Low risk across the board</Badge>;
                  }
                  return risks.map((r) => (
                    <Badge key={r.key} color={r.value >= 0.6 ? "red" : "orange"}>
                      {r.label}
                    </Badge>
                  ));
                })()}
              </div>
            </div>
          );
        })}
      </div>

      <Text variant="mini" color="tertiary">
        Forecasts use measured language and are estimates, not certainties. Confidence falls the further out we look.
      </Text>
    </div>
  );
}
