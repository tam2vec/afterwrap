// Saved Ideas — a cross-session library of candidates the user bookmarked with
// "Save" (in the Candidate Lab or on the Gift Afterlife winner). Each entry links
// back to its Gift Studio session so the idea can be reopened in context.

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
import { Bookmark, ExternalLink, Trash2 } from "lucide-react";

import { api, queryKeys } from "../lib/api";
import { compactTitle, formatCurrency, formatDate } from "../lib/format";

export function SavedView() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const savedQuery = useQuery({ queryKey: queryKeys.saved, queryFn: () => api.saved.list() });
  const saved = savedQuery.data ?? [];

  const remove = useMutation({
    mutationFn: (id: string) => api.saved.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.saved }),
  });

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>Saved Ideas</ToolbarTitle>
          </ToolbarContent>
        </Toolbar>
      }
    >
      {saved.length === 0 ? (
        <EmptyState
          title="No saved ideas yet"
          description="Press Save on any candidate in Gift Studio to bookmark it here — with its Fit, cost, and why it fits, ready for when you're ready to buy."
        />
      ) : (
        <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
          <Text variant="small" color="secondary">
            Your gift shortlist — options to revisit before you buy.
          </Text>
          {saved.map((idea) => {
            const strongFit = idea.fit !== undefined && idea.fit >= 75;
            const highConfidence = idea.confidence !== undefined && idea.confidence >= 75;
            return (
              <div key={idea.id} className="flex flex-col gap-2.5 rounded-card border border-separator p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <Bookmark className="size-4 shrink-0 text-secondary" />
                      <Text variant="strong" truncate>
                        {compactTitle(idea.concept)}
                      </Text>
                    </div>
                    <Text variant="mini" color="tertiary">
                      For {idea.recipientName} · saved {formatDate(idea.savedAt)}
                    </Text>
                  </div>
                  <Button
                    size="small"
                    variant="transparent"
                    className="shrink-0"
                    onClick={() => remove.mutate(idea.id)}
                    aria-label="Remove saved idea"
                  >
                    <Trash2 className="size-3.5" /> Remove
                  </Button>
                </div>

                <Text variant="small" className="line-clamp-2">
                  {idea.whyFits}
                </Text>

                <div className="flex flex-wrap items-center gap-1.5">
                  {strongFit ? <Badge color="green">Strong fit</Badge> : null}
                  {highConfidence ? <Badge color="blue">High confidence</Badge> : null}
                  {!strongFit && !highConfidence ? <Badge color="secondary">Saved for later</Badge> : null}
                  {idea.fit !== undefined ? <Badge color="purple">Fit {Math.round(idea.fit)}</Badge> : null}
                  {idea.confidence !== undefined ? (
                    <Badge>Confidence {Math.round(idea.confidence)}</Badge>
                  ) : null}
                  <Badge color="green">
                    {formatCurrency(idea.estimatedCostMin, idea.currency)}–
                    {formatCurrency(idea.estimatedCostMax, idea.currency)}
                  </Badge>
                </div>

                <div className="flex justify-end">
                  <Button
                    size="small"
                    variant="filled"
                    onClick={() => navigate({ to: "/studio/$sessionId", params: { sessionId: idea.sessionId } })}
                  >
                    <ExternalLink className="size-3.5" /> Open in Gift Studio
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ScrollArea>
  );
}
