// Intelligent clue entry. The user types a natural-language observation; the app
// classifies it and shows "We understood this as…" with an editable category.
// Inferences stay UNCONFIRMED (pending) until the user approves them — only
// confirmed/edited clues affect recommendations.

import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Text,
} from "@glaze/core/components";
import { Check, Sparkles, X } from "lucide-react";

import type { Clue, ClueCategory } from "@main/services/types";
import { api, queryKeys } from "../main/lib/api";
import { CLUE_META, CLUE_PICKER_ORDER } from "../main/lib/constants";
import { relativeAge } from "../main/lib/format";

export function ClueManager({ personId, clues }: { personId: string; clues: Clue[] }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");

  function invalidate() {
    qc.invalidateQueries({ queryKey: queryKeys.person(personId) });
    qc.invalidateQueries({ queryKey: queryKeys.clues(personId) });
    qc.invalidateQueries({ queryKey: queryKeys.people });
  }

  // Classify the natural-language text, then store as a PENDING (unconfirmed) clue.
  const addFromText = useMutation({
    mutationFn: async () => {
      const observation = text.trim();
      const cls = await api.clues.classify(observation);
      await api.clues.add(personId, {
        meaning: observation,
        category: cls.category,
        confidence: cls.confidence,
        source: "manual",
        status: "pending",
      });
    },
    onSuccess: () => {
      setText("");
      invalidate();
    },
  });

  const setStatus = useMutation({
    mutationFn: (v: { clueId: string; status: Clue["status"] }) => api.clues.updateStatus(personId, v.clueId, v.status),
    onSuccess: invalidate,
  });
  const updateCategory = useMutation({
    mutationFn: (v: { clueId: string; category: ClueCategory }) => api.clues.update(personId, v.clueId, { category: v.category }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (clueId: string) => api.clues.delete(personId, clueId),
    onSuccess: invalidate,
  });

  const pending = clues.filter((c) => c.status === "pending");
  const active = clues.filter((c) => c.status === "confirmed" || c.status === "edited");
  const rejected = clues.filter((c) => c.status === "rejected");

  async function confirm(clue: Clue, category: ClueCategory) {
    if (category !== clue.category) await updateCategory.mutateAsync({ clueId: clue.id, category });
    else await setStatus.mutateAsync({ clueId: clue.id, status: "confirmed" });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Text variant="small" color="secondary">
          Just describe what you've noticed — we'll sort it into the right kind of clue for you to confirm.
        </Text>
        <div className="flex items-center gap-2">
          <Input
            value={text}
            placeholder="e.g. He keeps saying he wants to explore the old city but never does"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && text.trim() && !addFromText.isPending) addFromText.mutate();
            }}
          />
          <Button variant="filled" onClick={() => addFromText.mutate()} disabled={!text.trim() || addFromText.isPending}>
            {addFromText.isPending ? "Reading…" : "Add clue"}
          </Button>
        </div>
      </div>

      {clues.length === 0 ? (
        <EmptyState
          placement="inline"
          title="No clues yet"
          description="Add what you know, or run the interview. We won't guess from stereotypes — only clues you confirm shape recommendations."
        />
      ) : null}

      {pending.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Text variant="small-strong" color="secondary">
            Review these
          </Text>
          {pending.map((c) => (
            <PendingClueRow
              key={c.id}
              clue={c}
              onConfirm={(cat) => confirm(c, cat)}
              onReject={() => setStatus.mutate({ clueId: c.id, status: "rejected" })}
            />
          ))}
        </div>
      ) : null}

      {active.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Text variant="small-strong" color="secondary">
            Confirmed
          </Text>
          {active.map((c) => (
            <ClueRow key={c.id} clue={c}>
              <Button size="small" variant="transparent" onClick={() => setStatus.mutate({ clueId: c.id, status: "rejected" })}>
                Reject
              </Button>
              <Button size="small" variant="transparent" onClick={() => remove.mutate(c.id)}>
                Delete
              </Button>
            </ClueRow>
          ))}
        </div>
      ) : null}

      {rejected.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Separator />
          <Text variant="small-strong" color="tertiary">
            Rejected
          </Text>
          {rejected.map((c) => (
            <ClueRow key={c.id} clue={c} muted>
              <Button size="small" variant="transparent" onClick={() => setStatus.mutate({ clueId: c.id, status: "confirmed" })}>
                Restore
              </Button>
            </ClueRow>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PendingClueRow({
  clue,
  onConfirm,
  onReject,
}: {
  clue: Clue;
  onConfirm: (category: ClueCategory) => void;
  onReject: () => void;
}) {
  const [category, setCategory] = useState<ClueCategory>(clue.category);
  return (
    <div className="flex flex-col gap-2 rounded-card border border-separator p-3">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
        <Text variant="small">{clue.meaning}</Text>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-6">
        <Text variant="small" color="secondary">
          We understood this as
        </Text>
        <Select value={category} onValueChange={(v) => setCategory(v as ClueCategory)}>
          <SelectTrigger size="small" variant="filled">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CLUE_PICKER_ORDER.map((cat) => (
              <SelectItem key={cat} value={cat} sublabel={CLUE_META[cat].blurb}>
                {CLUE_META[cat].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Text variant="mini" color="tertiary" className="pl-6">
        {CLUE_META[category].blurb}
      </Text>
      <div className="flex items-center gap-1.5 pl-6">
        <Button size="small" variant="filled" onClick={() => onConfirm(category)}>
          <Check className="size-3.5" /> Confirm
        </Button>
        <Button size="small" variant="transparent" onClick={onReject}>
          <X className="size-3.5" /> Discard
        </Button>
      </div>
    </div>
  );
}

function ClueRow({ clue, muted, children }: { clue: Clue; muted?: boolean; children: ReactNode }) {
  const meta = CLUE_META[clue.category];
  const Icon = meta.icon;
  return (
    <div className="flex items-start gap-3 rounded-card bg-well p-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-tertiary" />
      <div className="min-w-0 flex-1">
        <Text variant="small" color={muted ? "tertiary" : "primary"}>
          {clue.meaning}
        </Text>
        <div className="mt-1 flex items-center gap-1.5">
          <Badge color={meta.color}>{meta.label}</Badge>
          <Text variant="mini" color="quaternary">
            {relativeAge(clue.refreshedAt ?? clue.date ?? clue.createdAt)}
          </Text>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}
