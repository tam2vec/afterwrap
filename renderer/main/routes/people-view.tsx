import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  List,
  ScrollArea,
  Text,
  Toolbar,
  ToolbarActions,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { Trash2, UserPlus } from "lucide-react";

import { api, queryKeys } from "../lib/api";
import { RELATIONSHIP_OPTIONS } from "../lib/constants";
import { CreateRecipientDialog } from "../../components/create-recipient-dialog";

export function PeopleView() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const people = useQuery({ queryKey: queryKeys.people, queryFn: api.people.list });
  const prefs = useQuery({ queryKey: queryKeys.prefs, queryFn: api.prefs.get });
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const deletePerson = useMutation({
    mutationFn: (id: string) => api.people.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.people });
      qc.invalidateQueries({ queryKey: queryKeys.prefs });
      setDeleteTarget(null);
    },
  });

  const relationshipLabel = (value: string) =>
    RELATIONSHIP_OPTIONS.find((r) => r.value === value)?.label ?? value;

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>People</ToolbarTitle>
          </ToolbarContent>
          <ToolbarActions>
            <Button variant="glass" size="large" onClick={() => setOpen(true)}>
              <UserPlus className="size-4.5" /> Add
            </Button>
          </ToolbarActions>
        </Toolbar>
      }
    >
      <div className="p-4">
        {people.data && people.data.length === 0 ? (
          <EmptyState
            title="No recipients yet"
            description="Add someone you're choosing a gift for. Afterwrap keeps a private, local profile of what you actually know about them."
            actions={<Button onClick={() => setOpen(true)}>Add a recipient</Button>}
          />
        ) : (
          <List.Root items={people.data ?? []} getItemKey={(p) => p.id}>
            {(people.data ?? []).map((p) => (
              <List.Item
                key={p.id}
                item={p}
                onClick={() => navigate({ to: "/people/$personId", params: { personId: p.id } })}
              >
                <div className="flex w-full items-center gap-3 py-1">
                  <div className="min-w-0 flex-1">
                    <List.ItemTitle>{p.name}</List.ItemTitle>
                    <Text variant="small" color="secondary">
                      {relationshipLabel(p.relationship)}
                    </Text>
                  </div>
                  {p.isDemo ? <Badge color="purple">Demo</Badge> : null}
                  <Badge color={p.confirmedClueCount >= 4 ? "green" : p.confirmedClueCount >= 1 ? "yellow" : "secondary"}>
                    {p.confirmedClueCount} clue{p.confirmedClueCount === 1 ? "" : "s"}
                  </Badge>
                  <Button
                    size="small"
                    variant="transparent"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget({ id: p.id, name: p.name });
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </List.Item>
            ))}
          </List.Root>
        )}
      </div>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name ?? "this recipient"}?`}
        description="This permanently removes their profile, clues, gift candidates, and any bundle plans. This can't be undone."
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={() => {
          if (deleteTarget) deletePerson.mutate(deleteTarget.id);
        }}
      />

      <CreateRecipientDialog
        open={open}
        onOpenChange={setOpen}
        defaultRegion={prefs.data?.region ?? "US"}
        onCreated={(personId) => {
          setOpen(false);
          navigate({ to: "/people/$personId", params: { personId } });
        }}
      />
    </ScrollArea>
  );
}
