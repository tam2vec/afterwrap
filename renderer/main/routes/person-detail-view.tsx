import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  EmptyState,
  ScrollArea,
  Separator,
  TabsContent,
  TabsRoot,
  Tabs,
  TabsTrigger,
  Text,
  Toolbar,
  ToolbarActions,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { Wand2 } from "lucide-react";

import { api, queryKeys } from "../lib/api";
import { OCCASION_OPTIONS, RELATIONSHIP_OPTIONS } from "../lib/constants";
import { daysLabel, formatCurrency } from "../lib/format";
import { ProfileEditor } from "../../components/profile-editor";
import { ClueManager } from "../../components/clue-manager";
import { ClueStrip } from "../../components/clue-strip";
import { InterviewPanel } from "../../components/interview-panel";

export function PersonDetailView() {
  const { personId } = useParams({ strict: false }) as { personId: string };
  const search = useSearch({ strict: false }) as { tab?: "interview" | "profile" | "clues" };
  const navigate = useNavigate();
  const [tab, setTab] = useState<"interview" | "profile" | "clues">(search.tab ?? "interview");
  const person = useQuery({ queryKey: queryKeys.person(personId), queryFn: () => api.people.get(personId) });
  const prefs = useQuery({ queryKey: queryKeys.prefs, queryFn: api.prefs.get });

  // Follow the ?tab= search param when it changes (e.g. "Profile" from the Studio).
  useEffect(() => {
    if (search.tab) setTab(search.tab);
  }, [search.tab]);

  // Make this the active recipient so the Gift Studio nav resolves to them.
  useEffect(() => {
    void api.prefs.set({ activeRecipientId: personId });
  }, [personId]);

  if (person.isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Text color="tertiary">Loading…</Text>
      </div>
    );
  }

  const data = person.data;
  if (!data) {
    return (
      <ScrollArea className="h-full">
        <EmptyState title="Recipient not found" description="They may have been deleted." actions={<Button onClick={() => navigate({ to: "/people" })}>Back to People</Button>} />
      </ScrollArea>
    );
  }

  const { recipient, profile, occasions, clues } = data;
  const nextOccasion = [...occasions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
  const readiness = nextOccasion ? data.readiness[nextOccasion.id] : undefined;
  const confirmedCount = clues.filter((c) => c.status === "confirmed" || c.status === "edited").length;
  const occasionLabel = OCCASION_OPTIONS.find((o) => o.value === nextOccasion?.type)?.label;
  const relationshipLabel = RELATIONSHIP_OPTIONS.find((r) => r.value === recipient.relationship)?.label ?? recipient.relationship;

  async function openStudio() {
    const session = await api.session.getOrCreate(personId, nextOccasion?.id);
    navigate({ to: "/studio/$sessionId", params: { sessionId: session.id } });
  }

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>{recipient.partnerName ? `${recipient.name} & ${recipient.partnerName}` : recipient.name}</ToolbarTitle>
          </ToolbarContent>
          <ToolbarActions>
            <Button variant="glass" size="large" onClick={openStudio}>
              <Wand2 className="size-4.5" /> Gift Studio
            </Button>
          </ToolbarActions>
        </Toolbar>
      }
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{relationshipLabel}</Badge>
          {nextOccasion ? (
            <Badge color="blue">
              {occasionLabel} · {daysLabel(readiness?.daysRemaining ?? 0)}
              {nextOccasion.ageTurning ? ` · turning ${nextOccasion.ageTurning}` : ""}
            </Badge>
          ) : null}
          <Badge color="secondary">Budget {formatCurrency(profile.budget.total, recipient.currency)}</Badge>
          {recipient.isDemo ? <Badge color="purple">Demo</Badge> : null}
        </div>

        {confirmedCount > 0 ? (
          <div className="flex flex-col gap-2">
            <Text variant="small-strong" color="secondary">
              What we know
            </Text>
            <ClueStrip clues={clues} />
          </div>
        ) : null}

        <Separator />

        <TabsRoot value={tab} onValueChange={(v) => setTab(v as "interview" | "profile" | "clues")}>
          <Tabs size="large">
            <TabsTrigger value="interview">Interview</TabsTrigger>
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="clues">Clues</TabsTrigger>
          </Tabs>
          <TabsContent value="interview" className="pt-4">
            <InterviewPanel
              personId={personId}
              recipientName={recipient.name}
              aiEnabled={prefs.data?.aiEnabled ?? true}
              knownCategories={clues.filter((c) => c.status === "confirmed" || c.status === "edited").map((c) => c.category)}
            />
          </TabsContent>
          <TabsContent value="profile" className="pt-4">
            <ProfileEditor person={data} />
          </TabsContent>
          <TabsContent value="clues" className="pt-4">
            <ClueManager personId={personId} clues={clues} />
          </TabsContent>
        </TabsRoot>
      </div>
    </ScrollArea>
  );
}
