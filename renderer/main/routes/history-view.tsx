// Gift History — finalized gift plans. Each plan is recorded when the user hits
// "Finish gift plan" in the Bundle tab, capturing the winner, add-ons, total, and
// why it won. Reopening jumps back to the Gift Studio session behind the plan.

import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  EmptyState,
  ScrollArea,
  Text,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { ExternalLink, Gift, Search, Trash2 } from "lucide-react";

import { api, openExternal, queryKeys } from "../lib/api";
import { compactTitle, formatCurrency, formatDate } from "../lib/format";

export function HistoryView() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const historyQuery = useQuery({ queryKey: queryKeys.history, queryFn: () => api.history.list() });
  const plans = historyQuery.data ?? [];

  const remove = useMutation({
    mutationFn: (id: string) => api.history.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.history }),
  });

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>Gift History</ToolbarTitle>
          </ToolbarContent>
        </Toolbar>
      }
    >
      {plans.length === 0 ? (
        <EmptyState
          title="No finished plans yet"
          description="Hit Finish gift plan in the Bundle tab to record your final choice — winner, add-ons, total, and why it won, all saved here."
        />
      ) : (
        <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
          <Text variant="small" color="secondary">
            Your finished gift plans — a receipt of what you chose and why.
          </Text>
          {plans.map((plan) => (
            <div key={plan.id} className="flex flex-col gap-2.5 rounded-card border border-separator p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <Gift className="size-4 shrink-0 text-secondary" />
                    <Text variant="strong" truncate>
                      {compactTitle(plan.winnerConcept)}
                    </Text>
                  </div>
                  <Text variant="mini" color="tertiary">
                    For {plan.recipientName}
                    {plan.occasionLabel ? ` · ${plan.occasionLabel}` : ""} · finalized {formatDate(plan.finalizedAt)}
                  </Text>
                </div>
                <Button
                  size="small"
                  variant="transparent"
                  className="shrink-0"
                  onClick={() => remove.mutate(plan.id)}
                  aria-label="Remove gift plan"
                >
                  <Trash2 className="size-3.5" /> Remove
                </Button>
              </div>

              {plan.winnerReason ? (
                <div>
                  <Text variant="mini" color="tertiary">
                    You chose this because…
                  </Text>
                  <Text variant="small" className="line-clamp-2">
                    {plan.winnerReason}
                  </Text>
                </div>
              ) : null}

              {/* Every selected item — winner + add-ons — each with its own search link */}
              <div className="flex flex-col gap-1.5">
                {[
                  { concept: plan.winnerConcept, merchantUrl: plan.merchantUrl, isWinner: true },
                  ...plan.addOns.map((a) => ({ concept: a.concept, merchantUrl: a.merchantUrl, isWinner: false })),
                ].map((item, i) => (
                  <div key={`${plan.id}-${i}`} className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {item.isWinner ? (
                        <Badge color="green" className="shrink-0">
                          Winner
                        </Badge>
                      ) : null}
                      <Text variant="small" truncate>
                        {compactTitle(item.concept)}
                      </Text>
                    </div>
                    {item.merchantUrl ? (
                      <Button
                        size="small"
                        variant="glass"
                        className="shrink-0"
                        onClick={() => openExternal(item.merchantUrl as string)}
                      >
                        <Search className="size-3.5" /> Search
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-separator pt-2.5">
                <Badge color="green">Total {formatCurrency(plan.total, plan.currency)}</Badge>
                <Button
                  size="small"
                  variant="filled"
                  onClick={() => navigate({ to: "/studio/$sessionId", params: { sessionId: plan.sessionId } })}
                >
                  <ExternalLink className="size-3.5" /> View plan
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ScrollArea>
  );
}
