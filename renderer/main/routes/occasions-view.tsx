// Occasions overview: upcoming occasions across all recipients with days
// remaining, readiness, and urgency. Native Contacts/Calendar sourcing arrives
// in a later phase.

import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  EmptyState,
  List,
  ScrollArea,
  Text,
  Toolbar,
  ToolbarActions,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { CalendarHeart } from "lucide-react";

import { api, queryKeys } from "../lib/api";
import { OCCASION_OPTIONS } from "../lib/constants";
import { daysLabel } from "../lib/format";
import type { PeopleIndexEntry } from "@main/services/types";

const DAY_MS = 86_400_000;

function readinessBadge(count: number) {
  if (count >= 4) return <Badge color="green">Ready</Badge>;
  if (count >= 1) return <Badge color="yellow">Forming</Badge>;
  return <Badge color="secondary">Needs clues</Badge>;
}

function urgencyBadge(days: number) {
  if (days < 0) return <Badge color="secondary">Passed</Badge>;
  if (days <= 3) return <Badge color="red">Urgent</Badge>;
  if (days <= 10) return <Badge color="orange">Order soon</Badge>;
  return null;
}

export function OccasionsView() {
  const navigate = useNavigate();
  const people = useQuery({ queryKey: queryKeys.people, queryFn: api.people.list });

  const withOccasions = (people.data ?? [])
    .filter((p) => p.nextOccasionDate)
    .sort((a, b) => new Date(a.nextOccasionDate!).getTime() - new Date(b.nextOccasionDate!).getTime());

  function occasionLabel(entry: PeopleIndexEntry): string {
    return OCCASION_OPTIONS.find((o) => o.value === entry.nextOccasionType)?.label ?? "Occasion";
  }

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>Occasions</ToolbarTitle>
          </ToolbarContent>
          <ToolbarActions>
            <Button variant="glass" size="large" onClick={() => navigate({ to: "/people" })}>
              Add recipient
            </Button>
          </ToolbarActions>
        </Toolbar>
      }
    >
      <div className="p-4">
        {withOccasions.length === 0 ? (
          <EmptyState
            title="No upcoming occasions"
            description="Add a recipient and their occasion to see days remaining, readiness, and purchase urgency here."
            actions={<Button onClick={() => navigate({ to: "/people" })}>Add a recipient</Button>}
          />
        ) : (
          <List.Root items={withOccasions} getItemKey={(p) => p.id}>
            {withOccasions.map((p) => {
              const days = Math.ceil((new Date(p.nextOccasionDate!).getTime() - Date.now()) / DAY_MS);
              return (
                <List.Item
                  key={p.id}
                  item={p}
                  onClick={() => navigate({ to: "/people/$personId", params: { personId: p.id } })}
                >
                  <div className="flex w-full items-center gap-3 py-1">
                    <div className="rounded-md bg-control-subtle p-2">
                      <CalendarHeart className="size-4 text-[var(--accent)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <List.ItemTitle>
                        {p.name} · {occasionLabel(p)}
                      </List.ItemTitle>
                      <Text variant="small" color="secondary">
                        {daysLabel(days)}
                      </Text>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {urgencyBadge(days)}
                      {readinessBadge(p.confirmedClueCount)}
                    </div>
                  </div>
                </List.Item>
              );
            })}
          </List.Root>
        )}
      </div>
    </ScrollArea>
  );
}
