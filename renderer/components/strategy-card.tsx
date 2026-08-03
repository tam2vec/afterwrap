// Gift strategy card. Shows why-it-fits + confidence up front; failure modes,
// budget range, and giver-feeling behind progressive disclosure.

import {
  Badge,
  CollapsibleChevron,
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
  Separator,
  Text,
} from "@glaze/core/components";

import type { Clue, Strategy } from "@main/services/types";
import { STRATEGY_META } from "../main/lib/constants";
import { formatCurrency } from "../main/lib/format";
import { Meter } from "./meter";

export function StrategyCard({
  strategy,
  clues,
  currency,
}: {
  strategy: Strategy;
  clues: Clue[];
  currency: string;
}) {
  const meta = STRATEGY_META[strategy.type];
  const Icon = meta.icon;
  const supporting = clues.filter((c) => strategy.supportingClueIds.includes(c.id));

  return (
    <div className="rounded-card bg-well p-4 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-control-subtle p-2 shrink-0">
          <Icon className="size-4.5 text-[var(--accent)]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Text variant="strong">{strategy.title}</Text>
            <Badge>{meta.label}</Badge>
          </div>
          <Text variant="small" color="secondary" className="mt-0.5">
            {strategy.whyFits}
          </Text>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Text variant="small" color="secondary" className="w-20 shrink-0">
          Confidence
        </Text>
        <Meter value={strategy.confidence * 100} tone="neutral" />
        <Text variant="small-strong" className="w-8 shrink-0 text-right tabular-nums">
          {Math.round(strategy.confidence * 100)}
        </Text>
      </div>

      <CollapsibleRoot>
        <CollapsibleTrigger>
          <CollapsibleChevron /> Details
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col gap-3 pt-2">
            {supporting.length > 0 && (
              <div>
                <Text variant="small-strong" color="secondary">
                  Supported by
                </Text>
                <ul className="mt-1 flex flex-col gap-1">
                  {supporting.map((c) => (
                    <li key={c.id}>
                      <Text variant="small">• {c.meaning}</Text>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {strategy.failureModes.length > 0 && (
              <div>
                <Text variant="small-strong" color="secondary">
                  Could fail if
                </Text>
                <ul className="mt-1 flex flex-col gap-1">
                  {strategy.failureModes.map((f, i) => (
                    <li key={i}>
                      <Text variant="small" color="secondary">
                        • {f}
                      </Text>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {strategy.strongerIf && (
              <div>
                <Text variant="small-strong" color="secondary" className="block">
                  What would make it stronger
                </Text>
                <Text variant="small" className="mt-0.5 block">
                  {strategy.strongerIf}
                </Text>
              </div>
            )}
            <Separator />
            <div className="flex items-center justify-between">
              <Text variant="small" color="secondary">
                Budget range
              </Text>
              <Text variant="small-strong" className="tabular-nums">
                {formatCurrency(strategy.budgetRangeMin, currency)} – {formatCurrency(strategy.budgetRangeMax, currency)}
              </Text>
            </div>
            <div>
              <Text variant="small" color="secondary" className="block">
                How it feels from you
              </Text>
              <Text variant="small" className="mt-0.5 block">
                {strategy.giverFeeling}
              </Text>
            </div>
          </div>
        </CollapsibleContent>
      </CollapsibleRoot>
    </div>
  );
}
