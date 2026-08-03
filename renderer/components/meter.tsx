// Thin semantic meters used across scores, subscores, and the Afterlife grid.

import { cn } from "@glaze/core/utils";
import { Text } from "@glaze/core/components";

export type MeterTone = "accent" | "good" | "risk" | "warn" | "neutral";

const TONE_CLASS: Record<Exclude<MeterTone, "accent">, string> = {
  good: "bg-support-green-60",
  risk: "bg-support-red-60",
  warn: "bg-support-orange-60",
  neutral: "bg-[var(--fg-40)]",
};

export function Meter({ value, tone = "accent", className }: { value: number; tone?: MeterTone; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const isAccent = tone === "accent";
  return (
    <div className={cn("h-1.5 w-full rounded-pill bg-well overflow-hidden", className)}>
      <div
        className={cn("aw-meter-fill h-full rounded-pill", !isAccent && TONE_CLASS[tone])}
        style={{ width: `${pct}%`, ...(isAccent ? { backgroundColor: "var(--accent)" } : {}) }}
      />
    </div>
  );
}

export function ScoreRow({
  label,
  value,
  tone = "accent",
}: {
  label: string;
  value: number;
  tone?: MeterTone;
}) {
  return (
    <div className="flex items-center gap-3">
      <Text variant="small" color="secondary" className="w-20 shrink-0">
        {label}
      </Text>
      <Meter value={value} tone={tone} />
      <Text variant="small-strong" className="w-8 shrink-0 text-right tabular-nums">
        {Math.round(value)}
      </Text>
    </div>
  );
}

export function ScorePair({
  fit,
  confidence,
  fitReason,
  confidenceReason,
}: {
  fit: number;
  confidence: number;
  fitReason?: string;
  confidenceReason?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <ScoreRow label="Fit" value={fit} tone="accent" />
      {fitReason ? (
        <Text variant="mini" color="tertiary" className="block">
          {fitReason}
        </Text>
      ) : null}
      <ScoreRow label="Confidence" value={confidence} tone="neutral" />
      {confidenceReason ? (
        <Text variant="mini" color="tertiary" className="block">
          {confidenceReason}
        </Text>
      ) : null}
    </div>
  );
}
