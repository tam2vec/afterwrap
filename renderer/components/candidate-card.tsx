// Candidate card for the Gift Studio candidate lab. Shows deterministic Fit and
// Confidence separately, vetoes, why-it-works/fails, cost estimate, merchant
// search links, and the full feedback loop (accept/maybe/save/compare/reject/stop).

import { useState } from "react";
import {
  Badge,
  Button,
  Callout,
  CollapsibleChevron,
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
  Dialog,
  Label,
  RadioGroup,
  RadioGroupItem,
  Separator,
  Text,
  Textarea,
} from "@glaze/core/components";
import {
  Bookmark,
  Check,
  CircleHelp,
  CircleSlash,
  ExternalLink,
  GitCompare,
  ScanSearch,
  X,
} from "lucide-react";

import type { Candidate, Clue, FeedbackEntry, FeedbackVerdict, RejectionReason } from "@main/services/types";
import { openExternal } from "../main/lib/api";
import { CLUE_META, REJECTION_REASONS } from "../main/lib/constants";
import { buildGoogleSearchUrl, compactTitle, formatCurrency } from "../main/lib/format";
import { ScorePair } from "./meter";

const URGENCY_LABEL: Record<string, { label: string; color: "red" | "orange" | "secondary" }> = {
  passed: { label: "Date passed", color: "red" },
  urgent: { label: "Order now", color: "red" },
  soon: { label: "Order soon", color: "orange" },
  relaxed: { label: "", color: "secondary" },
};

const TIMING_COLOR: Record<string, "green" | "orange" | "secondary"> = {
  ready: "green",
  tight: "orange",
  voucher: "secondary",
};

export function CandidateCard({
  candidate,
  clues,
  currency,
  region,
  recipientName,
  deliveryLocation,
  feedback,
  inCompare,
  onFeedback,
  onToggleCompare,
  onRegret,
  onCorrectLearning,
  onRequestCity,
}: {
  candidate: Candidate;
  clues: Clue[];
  currency: string;
  region: string;
  recipientName: string;
  deliveryLocation?: string;
  feedback?: FeedbackEntry;
  inCompare: boolean;
  onFeedback: (verdict: FeedbackVerdict, reason?: RejectionReason) => void;
  onToggleCompare: () => void;
  onRegret: () => void;
  onCorrectLearning: (learned: string) => void;
  onRequestCity?: () => void;
}) {
  const score = candidate.score;
  const [reasonFor, setReasonFor] = useState<null | "reject" | "stop">(null);
  const [reason, setReason] = useState<RejectionReason>("too-generic");
  const [editingLearned, setEditingLearned] = useState(false);
  const [learnedDraft, setLearnedDraft] = useState("");

  const supporting = clues.filter((c) => candidate.supportingClueIds.includes(c.id));
  // 2–3 strongest supporting clues as chips (highest confidence, one per category).
  const clueChips = pickClueChips(supporting);
  const urgency = score ? URGENCY_LABEL[score.urgency] : undefined;
  const accepted = feedback?.verdict === "accept";
  // Build the Google link from the CURRENT city/region at render time (never a
  // placeholder or a stale city). null → a local experience with no city yet.
  const searchUrl = buildGoogleSearchUrl(candidate.searchTerms, region, candidate.attributes.form, deliveryLocation);
  const needsCity = searchUrl === null;

  return (
    <div className="rounded-card border border-separator p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Text variant="large-strong" className="block">
            {compactTitle(candidate.concept)}
          </Text>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge>{candidate.category}</Badge>
            {urgency && urgency.label ? <Badge color={urgency.color}>{urgency.label}</Badge> : null}
            {accepted ? <Badge color="green">Accepted</Badge> : null}
          </div>
        </div>
      </div>

      {score ? (
        <ScorePair
          fit={score.fit}
          confidence={score.confidence}
          fitReason={score.fitReason}
          confidenceReason={score.confidenceReason}
        />
      ) : null}

      {score && score.vetoes.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {score.vetoes.map((v) => (
            <Badge key={v.code} color={v.hard ? "red" : "orange"}>
              {v.label}
            </Badge>
          ))}
        </div>
      ) : null}

      {/* Timing — presentability vs fulfillment. Hard-late items already show a
          veto badge above, so only surface the graded state here. */}
      {score?.timing && !score.timing.hardVeto ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge color={TIMING_COLOR[score.timing.state]}>{score.timing.label}</Badge>
            {score.timing.state !== "ready" && score.timing.estimate ? (
              <Text variant="mini" color="tertiary">
                {score.timing.estimate}
              </Text>
            ) : null}
          </div>
          {score.timing.note ? (
            <Text variant="mini" color="secondary" className="block">
              {score.timing.note}
            </Text>
          ) : null}
        </div>
      ) : null}

      {/* One-line why it fits — full reasoning lives in Details */}
      <Text variant="small" className="line-clamp-2 block">
        {candidate.whyWorks}
      </Text>

      {clueChips.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {clueChips.map((c) => (
            <Badge key={c.id} color={CLUE_META[c.category].color}>
              {CLUE_META[c.category].label}
            </Badge>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between">
        <Text variant="small" color="secondary">
          Est. cost
        </Text>
        <Text variant="small-strong" className="tabular-nums">
          {formatCurrency(candidate.attributes.estimatedCostMin, currency)}–
          {formatCurrency(candidate.attributes.estimatedCostMax, currency)}
          <Text variant="mini" color="tertiary">
            {" "}estimate
          </Text>
        </Text>
      </div>

      {/* Find this gift — visible shopping action */}
      {score ? (
        <div>
          {needsCity ? (
            <Callout color="secondary">
              <div className="flex items-center justify-between gap-2">
                <Text variant="small">Add a city to search local experiences</Text>
                {onRequestCity && (
                  <Button size="small" variant="filled" onClick={onRequestCity}>
                    Add city
                  </Button>
                )}
              </div>
            </Callout>
          ) : searchUrl ? (
            <div className="flex flex-wrap gap-1.5">
              <Button size="small" variant="filled" onClick={() => openExternal(searchUrl)}>
                <ExternalLink className="size-3.5" /> Search on Google
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <CollapsibleRoot>
        <CollapsibleTrigger>
          <CollapsibleChevron /> Details
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col gap-3 pt-2">
            {candidate.whatItIs ? (
              <DetailField label="What it is" value={candidate.whatItIs} />
            ) : null}
            {supporting.length > 0 && (
              <div>
                <Text variant="small-strong" color="secondary" className="block">
                  Why this fits {recipientName}
                </Text>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {supporting.slice(0, 4).map((c) => (
                    <li key={c.id}>
                      <Text variant="small" className="block">
                        • {c.meaning}
                      </Text>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <DetailField label="Why it might fail" value={candidate.whyFails} />
            <DetailField label="How to personalise it" value={candidate.personalisationIdea} />
            <DetailField label="Check without spoiling the surprise" value={candidate.verificationQuestion} />
            {candidate.giftReceiptAdvice && candidate.giftReceiptAdvice !== "—" ? (
              <Text variant="small" color="secondary" className="block">
                {candidate.giftReceiptAdvice}
              </Text>
            ) : null}
          </div>
        </CollapsibleContent>
      </CollapsibleRoot>

      {feedback?.learned ? (
        <Callout color="secondary">
          <div className="flex items-center justify-between gap-2">
            <Text variant="small">{feedback.learned}</Text>
            <Button
              size="small"
              variant="transparent"
              onClick={() => {
                setLearnedDraft(feedback.learned ?? "");
                setEditingLearned(true);
              }}
            >
              Adjust
            </Button>
          </div>
        </Callout>
      ) : null}

      <Separator />

      <div className="flex flex-wrap gap-1.5">
        <Button size="small" variant={accepted ? "filled" : "transparent"} onClick={() => onFeedback("accept")}>
          <Check className="size-3.5" /> Accept
        </Button>
        <Button size="small" variant="transparent" onClick={() => onFeedback("maybe")}>
          <CircleHelp className="size-3.5" /> Maybe
        </Button>
        <Button size="small" variant="transparent" onClick={() => onFeedback("save")}>
          <Bookmark className="size-3.5" /> Save
        </Button>
        <Button size="small" variant={inCompare ? "filled" : "transparent"} onClick={onToggleCompare}>
          <GitCompare className="size-3.5" /> Compare
        </Button>
        <Button size="small" variant="transparent" onClick={onRegret}>
          <ScanSearch className="size-3.5" /> Regret test
        </Button>
        <Button size="small" variant="transparent" onClick={() => setReasonFor("reject")}>
          <X className="size-3.5" /> Reject
        </Button>
        <Button size="small" variant="transparent" onClick={() => setReasonFor("stop")}>
          <CircleSlash className="size-3.5" /> Stop
        </Button>
      </div>

      <Dialog
        open={reasonFor !== null}
        onOpenChange={(o) => !o && setReasonFor(null)}
        title={reasonFor === "stop" ? "Stop recommendations like this?" : "What didn't fit?"}
        description="This tunes what Afterwrap suggests next."
        confirmLabel="Submit feedback"
        onConfirm={() => {
          onFeedback(reasonFor === "stop" ? "stop" : "reject", reason);
          setReasonFor(null);
        }}
      >
        <RadioGroup value={reason} onValueChange={(v) => setReason(v as RejectionReason)}>
          {REJECTION_REASONS.map((r) => (
            <Label key={r.value}>
              <RadioGroupItem value={r.value} />
              {r.label}
            </Label>
          ))}
        </RadioGroup>
      </Dialog>

      <Dialog
        open={editingLearned}
        onOpenChange={setEditingLearned}
        title="Correct what was learned"
        confirmLabel="Save"
        onConfirm={() => {
          onCorrectLearning(learnedDraft.trim());
          setEditingLearned(false);
        }}
      >
        <Textarea value={learnedDraft} onChange={(e) => setLearnedDraft(e.target.value)} />
      </Dialog>
    </div>
  );
}

/** Strongest supporting clues as chips: highest confidence first, one per category, max 3. */
function pickClueChips(supporting: Clue[]): Clue[] {
  const seen = new Set<string>();
  const out: Clue[] = [];
  for (const c of [...supporting].sort((a, b) => b.confidence - a.confidence)) {
    if (seen.has(c.category)) continue;
    seen.add(c.category);
    out.push(c);
    if (out.length === 3) break;
  }
  return out;
}

/** A labelled detail row — label and value on their own lines so text never runs together. */
function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Text variant="small-strong" color="secondary" className="block">
        {label}
      </Text>
      <Text variant="small" className="mt-0.5 block">
        {value}
      </Text>
    </div>
  );
}
