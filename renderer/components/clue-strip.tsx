// Compact relationship strip: confirmed clues as restrained chips. Selecting a
// candidate illuminates its supporting clues; contradicting clues read as
// tension (red). A lightweight precursor to the full editorial timeline.

import { cn } from "@glaze/core/utils";
import { Text } from "@glaze/core/components";

import type { Clue } from "@main/services/types";
import { CLUE_META } from "../main/lib/constants";
import { relativeAge } from "../main/lib/format";

export function ClueStrip({
  clues,
  highlightIds,
  contradictIds,
}: {
  clues: Clue[];
  highlightIds?: string[];
  contradictIds?: string[];
}) {
  const confirmed = clues.filter((c) => c.status === "confirmed" || c.status === "edited");
  if (confirmed.length === 0) return null;
  const highlight = new Set(highlightIds ?? []);
  const contradict = new Set(contradictIds ?? []);
  const dimOthers = highlight.size > 0 || contradict.size > 0;

  return (
    <div className="flex flex-wrap gap-2">
      {confirmed.map((clue) => {
        const meta = CLUE_META[clue.category];
        const Icon = meta.icon;
        const isHi = highlight.has(clue.id);
        const isBad = contradict.has(clue.id);
        return (
          <div
            key={clue.id}
            className={cn(
              "flex items-center gap-2 rounded-pill border px-2.5 py-1 transition-opacity",
              isBad
                ? "border-support-red-40 bg-support-red-10"
                : isHi
                  ? "border-[var(--accent)] bg-control-subtle"
                  : "border-separator",
              dimOthers && !isHi && !isBad && "opacity-45",
            )}
            title={clue.meaning}
          >
            <Icon className={cn("size-3.5 shrink-0", isBad ? "text-support-red" : "text-tertiary")} />
            <Text variant="small" className="max-w-52 truncate">
              {clue.meaning}
            </Text>
            <Text variant="mini" color="quaternary" className="shrink-0">
              {relativeAge(clue.refreshedAt ?? clue.date)}
            </Text>
          </div>
        );
      })}
    </div>
  );
}
