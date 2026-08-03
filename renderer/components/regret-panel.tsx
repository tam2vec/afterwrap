// Regret Test — actively argues against a candidate before acceptance, and gives
// the strongest case for it too.

import { Badge, Separator, Text } from "@glaze/core/components";
import { Check, TriangleAlert } from "lucide-react";

import type { RegretTest } from "@main/services/types";
import { compactTitle } from "../main/lib/format";

const VERDICT: Record<RegretTest["verdict"], { label: string; color: "green" | "orange" | "red" }> = {
  clear: { label: "Looks clear", color: "green" },
  "proceed-with-care": { label: "Proceed with care", color: "orange" },
  reconsider: { label: "Worth reconsidering", color: "red" },
};

const SEVERITY_COLOR: Record<"low" | "medium" | "high", "secondary" | "orange" | "red"> = {
  low: "secondary",
  medium: "orange",
  high: "red",
};

export function RegretPanel({ regret }: { regret: RegretTest }) {
  const verdict = VERDICT[regret.verdict];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Text variant="strong">{compactTitle(regret.concept)}</Text>
        <Badge color={verdict.color}>{verdict.label}</Badge>
      </div>

      <div>
        <Text variant="small-strong" color="secondary">
          The case for it
        </Text>
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {regret.caseFor.map((c, i) => (
            <li key={i} className="flex items-start gap-2">
              <Check className="size-4 shrink-0 text-support-green" />
              <Text variant="small">{c}</Text>
            </li>
          ))}
        </ul>
      </div>

      <Separator />

      <div>
        <Text variant="small-strong" color="secondary">
          The case against it
        </Text>
        {regret.challenges.length === 0 ? (
          <Text variant="small" color="secondary" className="mt-1.5">
            No serious objections surfaced.
          </Text>
        ) : (
          <ul className="mt-1.5 flex flex-col gap-2">
            {regret.challenges.map((ch, i) => (
              <li key={i} className="flex items-start gap-2">
                <TriangleAlert className="size-4 shrink-0 text-support-orange" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Text variant="small-strong">{ch.dimension}</Text>
                    <Badge color={SEVERITY_COLOR[ch.severity]}>{ch.severity}</Badge>
                  </div>
                  <Text variant="small" color="secondary">
                    {ch.caseAgainst}
                  </Text>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
