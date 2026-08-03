// Adaptive interview. A short set of DISTINCT-GOAL questions that gather clues
// and preferences — it never asks the user to invent the gift. Each question
// probes a different information goal (mapped to a unique clue category), so it
// never re-asks the same concept in different words. It skips only goals already
// covered by a confirmed clue, and reports what breadth is still missing rather
// than implying confident recommendations. Answers are editable: go back, change,
// or skip — skipping creates no clue and no assumption. When AI is on, each
// question is phrased warmly via streaming.
//
// NOTE: `q` must never be undefined during render. The React Compiler hoists
// property reads (q.base, q.options, …) into memo dependencies that run before any
// early return, so an out-of-range index would crash. The index is always clamped.

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Callout, Input, Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { useGlazeAI } from "@glaze/core/hooks";
import { ChevronLeft } from "lucide-react";

import type { ClueCategory } from "@main/services/types";
import { api, queryKeys } from "../main/lib/api";
import { assessBreadth, INTERVIEW_QUESTIONS, type InterviewQuestion } from "../main/lib/interview";

interface Answer {
  value: string;
  clueId?: string;
  skipped?: boolean;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join("; ")}; and ${items[items.length - 1]}`;
}

export function InterviewPanel({
  personId,
  recipientName,
  aiEnabled,
  knownCategories,
}: {
  personId: string;
  recipientName: string;
  aiEnabled: boolean;
  knownCategories: ClueCategory[];
}) {
  const qc = useQueryClient();
  const { streamText, state, enableInHost } = useGlazeAI();
  // Adaptive: only ask about things we don't already have a confirmed clue for,
  // so the interview never repeats answered information. Computed once on mount
  // (kept stable while the user answers, which itself adds clues).
  const [questions] = useState<InterviewQuestion[]>(() => {
    const known = new Set(knownCategories);
    return INTERVIEW_QUESTIONS.filter((q) => !known.has(q.category));
  });
  // Live breadth (recomputed as answers add clues) — what we still need to learn.
  const breadth = assessBreadth(knownCategories);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [index, setIndex] = useState(0);
  const [display, setDisplay] = useState("");
  const [free, setFree] = useState("");
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const abortRef = useRef<AbortController | null>(null);

  // Clamp so q is always defined (see file header). Fall back to the first
  // question if the adaptive set is empty, so property reads never hit undefined.
  const clamped = questions.length ? Math.max(0, Math.min(index, questions.length - 1)) : 0;
  const q = questions[clamped] ?? INTERVIEW_QUESTIONS[0];
  const current = answers[q.id];
  const answeredCount = Object.values(answers).filter((a) => !a.skipped).length;

  function invalidate() {
    qc.invalidateQueries({ queryKey: queryKeys.person(personId) });
    qc.invalidateQueries({ queryKey: queryKeys.people });
  }

  // Phrase the current question (AI streaming when on).
  useEffect(() => {
    if (!started || finished) return;
    if (!aiEnabled) {
      setDisplay(q.base);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDisplay("");
    void (async () => {
      try {
        await streamText({
          model: "fast",
          maxOutputTokens: 60,
          abortSignal: controller.signal,
          prompt: `Rephrase this gift-interview question warmly and briefly (one sentence, no preamble, no quotes) for someone choosing a gift for ${recipientName}: "${q.base}"`,
          onTextDelta: (delta) => setDisplay((cur) => cur + delta),
        });
      } catch (error) {
        if (error instanceof Error && "state" in error && (error as { state: string }).state === "host-unavailable") {
          await enableInHost();
        } else {
          setDisplay(q.base);
        }
      }
    })();
    return () => controller.abort();
  }, [started, finished, clamped, aiEnabled]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Sync the free-text box when revisiting a free-typed answer.
  useEffect(() => {
    const cq = questions[clamped];
    if (!cq) return;
    const a = answers[cq.id];
    setFree(a && !a.skipped && !cq.options.includes(a.value) ? a.value : "");
  }, [clamped, answers, questions]);

  async function record(value: string, skip: boolean) {
    const prev = answers[q.id];
    if (skip) {
      if (prev?.clueId) await api.clues.delete(personId, prev.clueId);
      setAnswers((a) => ({ ...a, [q.id]: { value, skipped: true } }));
    } else {
      const meaning = `${q.short}: ${value}`;
      if (prev?.clueId) {
        await api.clues.update(personId, prev.clueId, { meaning });
        setAnswers((a) => ({ ...a, [q.id]: { value, clueId: prev.clueId } }));
      } else {
        const clue = await api.clues.add(personId, {
          meaning,
          category: q.category,
          confidence: 0.7,
          source: "interview",
          status: "confirmed",
        });
        setAnswers((a) => ({ ...a, [q.id]: { value, clueId: clue.id } }));
      }
    }
    invalidate();
  }

  function goNext() {
    if (clamped < questions.length - 1) setIndex(clamped + 1);
    else setFinished(true);
  }

  async function choose(value: string) {
    await record(value, false);
    setFree("");
    goNext();
  }

  async function skip(value: string) {
    await record(value, true);
    setFree("");
    goNext();
  }

  if (questions.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Text variant="strong">You've already told us the essentials.</Text>
        <Text variant="small" color="secondary">
          We have confirmed clues across the areas the interview would ask about. Add anything specific in the Clues tab,
          or head to the Gift Studio.
        </Text>
      </div>
    );
  }

  if (!started) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Text variant="small" color="secondary">
          {questions.length} quick question{questions.length === 1 ? "" : "s"} tailored to what we don't know yet —
          answer what you know, change answers anytime, and skip anything that doesn't fit. Skipping never creates an
          assumption.
        </Text>
        <Button variant="accent" onClick={() => setStarted(true)}>
          {answeredCount > 0 ? "Resume interview" : "Start the interview"}
        </Button>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Text variant="strong">{breadth.ready ? "Enough to recommend with confidence." : "That's a good start."}</Text>
        <Text variant="small" color="secondary">
          You captured {answeredCount} clue{answeredCount === 1 ? "" : "s"}.{" "}
          {breadth.ready
            ? "You can revisit answers anytime or head to the Gift Studio."
            : `To recommend more confidently, it would help to learn ${joinList(breadth.missing)}.`}
        </Text>
        <div className="flex items-center gap-2">
          <Button
            variant="filled"
            onClick={() => {
              setFinished(false);
              setIndex(0);
            }}
          >
            Review answers
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {breadth.ready ? (
        <Callout color="secondary">
          We've learned enough breadth for a confident recommendation. Keep going to sharpen it, or head to the Gift
          Studio.
        </Callout>
      ) : (
        <Callout color="secondary">
          Not enough yet for a confident recommendation — we still want to learn {joinList(breadth.missing)}.
        </Callout>
      )}

      <div className="min-h-14 rounded-card bg-well p-4">
        <Text variant="large">{display || q.base}</Text>
        <Text variant="mini" color="tertiary" className="mt-1 block">
          Question {clamped + 1} of {questions.length}
          {state === "loading" ? " · phrasing…" : ""}
          {current ? (current.skipped ? " · skipped" : " · answered") : ""}
        </Text>
      </div>

      <div className="flex flex-wrap gap-2">
        {q.options.map((opt) => {
          const selected = current && !current.skipped && current.value === opt;
          return (
            <Button key={opt} size="small" variant={selected ? "filled" : "muted"} onClick={() => choose(opt)}>
              {opt}
            </Button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <Input
          value={free}
          placeholder="Or type your own answer…"
          onChange={(e) => setFree(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && free.trim()) void choose(free.trim());
          }}
        />
        <Button variant="filled" disabled={!free.trim()} onClick={() => void choose(free.trim())}>
          Add
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {["Not sure", "Not relevant", "Skip"].map((label) => (
          <Button key={label} size="small" variant="transparent" onClick={() => void skip(label)}>
            {label}
          </Button>
        ))}
      </div>

      <div className={cn("flex items-center justify-between pt-1")}>
        <Button variant="transparent" disabled={clamped === 0} onClick={() => setIndex(clamped - 1)}>
          <ChevronLeft className="size-4" /> Back
        </Button>
        <Button variant="transparent" onClick={() => setFinished(true)}>
          Finish
        </Button>
      </div>
    </div>
  );
}
