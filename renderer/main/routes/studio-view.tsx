// Gift Studio: strategies → candidate lab → Gift Afterlife → bundle, plus the
// persistent "Would they be into…?" composer. AI proposes; deterministic logic
// scores, compares, and totals. Regret Test opens per candidate.

import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Dialog,
  EmptyState,
  Input,
  NumberInput,
  ScrollArea,
  Tabs,
  TabsContent,
  TabsRoot,
  TabsTrigger,
  Text,
  Toolbar,
  ToolbarActions,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { ExternalLink, RefreshCw, Send, Sparkles, Trophy } from "lucide-react";

import { api, openExternal, queryKeys } from "../lib/api";
import { buildGoogleSearchUrl, compactTitle, formatCurrency } from "../lib/format";
import type {
  AfterlifeAssumptions,
  AfterlifeComparison,
  Candidate,
  FeedbackEntry,
  FeedbackVerdict,
  RegretTest,
  RejectionReason,
} from "@main/services/types";
import { StrategyCard } from "../../components/strategy-card";
import { CandidateCard } from "../../components/candidate-card";
import { AfterlifeTimeline } from "../../components/afterlife-timeline";
import { RegretPanel } from "../../components/regret-panel";
import { AiStatusBanner } from "../../components/ai-status-banner";
import { ScorePair } from "../../components/meter";

// Conservative (upper-bound) estimate — used only until the user enters an actual price.
function conservativeEstimate(c: Candidate): number {
  return c.attributes.estimatedCostMax;
}

export function StudioView() {
  const { sessionId } = useParams({ strict: false }) as { sessionId: string };
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState("strategies");

  const sessionQuery = useQuery({ queryKey: queryKeys.session(sessionId), queryFn: () => api.session.get(sessionId) });
  const session = sessionQuery.data ?? null;
  const personId = session?.personId;

  const personQuery = useQuery({
    queryKey: personId ? queryKeys.person(personId) : ["person", "none"],
    queryFn: () => api.people.get(personId as string),
    enabled: !!personId,
  });
  const person = personQuery.data ?? null;
  const currency = person?.recipient.currency ?? "USD";
  const region = person?.recipient.region ?? "US";
  const deliveryLocation = person?.recipient.deliveryLocation;
  const clues = person?.clues ?? [];

  const [showAllStrategies, setShowAllStrategies] = useState(false);
  const [genNotice, setGenNotice] = useState<string | null>(null);

  function invalidateSession() {
    qc.invalidateQueries({ queryKey: queryKeys.session(sessionId) });
  }

  const genStrategies = useMutation({
    mutationFn: () => api.session.generateStrategies(sessionId),
    onSuccess: (res) => {
      setGenNotice(noticeFor(res.usedFallback, res.blocked, res.fromCache));
      invalidateSession();
    },
  });
  const genCandidates = useMutation({
    mutationFn: () => api.session.generateCandidates(sessionId),
    onSuccess: (res) => {
      setGenNotice(noticeFor(res.usedFallback, res.blocked, res.fromCache));
      invalidateSession();
    },
  });
  // Free, deterministic refresh: re-score every candidate against the current
  // inputs (city, budget, occasion date) so scores, urgency/Order-soon, and
  // Google search links update — and the "changed" notice clears — with NO AI
  // credits spent. This covers everything except generating brand-new ideas
  // (the per-tab Regenerate buttons do that).
  const refresh = useMutation({
    mutationFn: () => api.session.rescore(sessionId),
    onSuccess: invalidateSession,
  });
  const feedback = useMutation({
    mutationFn: (v: { candidateId: string; verdict: FeedbackVerdict; reason?: RejectionReason }) =>
      api.session.feedback(sessionId, v.candidateId, v.verdict, v.reason),
    onSuccess: invalidateSession,
  });
  const setCompare = useMutation({
    mutationFn: (ids: string[]) => api.session.setCompare(sessionId, ids),
    onSuccess: invalidateSession,
  });
  const correctLearning = useMutation({
    mutationFn: (v: { candidateId: string; learned: string }) =>
      api.session.correctLearning(sessionId, v.candidateId, v.learned),
    onSuccess: invalidateSession,
  });

  // Regret dialog
  const [regret, setRegret] = useState<RegretTest | null>(null);
  async function openRegret(candidateId: string) {
    const r = await api.session.regret(sessionId, candidateId);
    setRegret(r);
  }

  // Afterlife
  const [comparison, setComparison] = useState<AfterlifeComparison | null>(null);
  useEffect(() => {
    if (tab !== "afterlife" || !session) return;
    void api.session.afterlife(sessionId).then(setComparison);
  }, [tab, sessionId, session]);
  async function changeAssumptions(next: AfterlifeAssumptions) {
    const updated = await api.session.afterlife(sessionId, next);
    setComparison(updated);
  }

  // Composer
  const [ideaText, setIdeaText] = useState("");
  const [ideaResult, setIdeaResult] = useState<Candidate | null>(null);
  async function analyzeIdea() {
    if (!ideaText.trim() || !personId) return;
    const { candidate } = await api.session.analyzeIdea(personId, ideaText.trim());
    setIdeaResult(candidate);
    setIdeaText("");
  }

  const feedbackByCandidate = useMemo(() => {
    const map = new Map<string, FeedbackEntry>();
    session?.feedback.forEach((f) => {
      if (!map.has(f.candidateId)) map.set(f.candidateId, f);
    });
    return map;
  }, [session]);

  if (sessionQuery.isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Text color="tertiary">Loading studio…</Text>
      </div>
    );
  }
  if (!session) {
    return (
      <ScrollArea className="h-full">
        <EmptyState
          title="Session not found"
          description="Start again from a recipient."
          actions={<Button onClick={() => navigate({ to: "/people" })}>Go to People</Button>}
        />
      </ScrollArea>
    );
  }

  const strategies = session.strategies;
  const candidates = session.candidates;
  const compareIds = session.compareIds;
  const shownStrategies = showAllStrategies ? strategies : strategies.slice(0, 3);

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>{person ? `${person.recipient.name} · Gift Studio` : "Gift Studio"}</ToolbarTitle>
          </ToolbarContent>
          <ToolbarActions>
            {personId ? (
              <Button
                variant="glass"
                size="large"
                onClick={() => navigate({ to: "/people/$personId", params: { personId }, search: { tab: "profile" } })}
              >
                Profile
              </Button>
            ) : null}
          </ToolbarActions>
        </Toolbar>
      }
      footer={
        <div className="flex items-center gap-2 border-t border-separator bg-[var(--bg)] px-4 py-2.5">
          <Input
            value={ideaText}
            placeholder="Check a gift idea…"
            onChange={(e) => setIdeaText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void analyzeIdea();
            }}
          />
          <Button variant="filled" onClick={() => void analyzeIdea()} disabled={!ideaText.trim()}>
            <Send className="size-4" /> Check
          </Button>
        </div>
      }
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4">
        <AiStatusBanner />
        {genNotice ? <Callout color="secondary" onDismiss={() => setGenNotice(null)}>{genNotice}</Callout> : null}
        {session.stale ? (
          <Callout color="secondary">
            <div className="flex items-center justify-between gap-3">
              <Text variant="small" color="secondary">
                Their details changed — refresh to update scores, urgency, and search links (free).
              </Text>
              <Button
                variant="filled"
                size="small"
                className="shrink-0"
                onClick={() => refresh.mutate()}
                disabled={refresh.isPending}
              >
                <RefreshCw className="size-3.5" /> {refresh.isPending ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          </Callout>
        ) : null}

        <TabsRoot value={tab} onValueChange={setTab}>
          <Tabs size="large">
            <TabsTrigger value="strategies">Strategies</TabsTrigger>
            <TabsTrigger value="candidates">Candidate Lab</TabsTrigger>
            <TabsTrigger value="afterlife">Gift Afterlife</TabsTrigger>
            <TabsTrigger value="bundle">Bundle</TabsTrigger>
          </Tabs>

          {/* Strategies */}
          <TabsContent value="strategies" className="pt-4">
            {strategies.length === 0 ? (
              <EmptyState
                title="Start with strategies, not products"
                description="Afterwrap first proposes diversified ways to give — upgrade, enable, remember, experience, and more — grounded in confirmed clues."
                actions={
                  <Button variant="accent" onClick={() => genStrategies.mutate()} disabled={genStrategies.isPending}>
                    {genStrategies.isPending ? "Thinking…" : "Generate strategies"}
                  </Button>
                }
              />
            ) : (
              <div className="flex flex-col gap-3">
                {shownStrategies.map((s) => (
                  <StrategyCard key={s.id} strategy={s} clues={clues} currency={currency} />
                ))}
                <div className="flex items-center justify-between">
                  {strategies.length > 3 ? (
                    <Button variant="transparent" onClick={() => setShowAllStrategies((v) => !v)}>
                      {showAllStrategies ? "Show top 3" : `Show all ${strategies.length}`}
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button variant="filled" onClick={() => genStrategies.mutate()} disabled={genStrategies.isPending}>
                    Regenerate
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* Candidate Lab */}
          <TabsContent value="candidates" className="pt-4">
            {candidates.length === 0 ? (
              <EmptyState
                title="Build a shortlist"
                description="Generate a diverse set of candidates — each scored for Fit and Confidence, with why it works, why it might fail, and where to find it."
                actions={
                  <Button variant="accent" onClick={() => genCandidates.mutate()} disabled={genCandidates.isPending}>
                    {genCandidates.isPending ? "Thinking…" : "Generate candidates"}
                  </Button>
                }
              />
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <Text variant="small" color="secondary">
                    {compareIds.length > 0 ? `${compareIds.length} queued for Afterlife` : "Add candidates to compare in Gift Afterlife"}
                  </Text>
                  <Button variant="filled" onClick={() => genCandidates.mutate()} disabled={genCandidates.isPending}>
                    Regenerate
                  </Button>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {candidates.map((c) => (
                    <CandidateCard
                      key={c.id}
                      candidate={c}
                      clues={clues}
                      currency={currency}
                      region={region}
                      recipientName={person?.recipient.name ?? "them"}
                      deliveryLocation={deliveryLocation}
                      feedback={feedbackByCandidate.get(c.id)}
                      inCompare={compareIds.includes(c.id)}
                      onFeedback={(verdict, reason) => feedback.mutate({ candidateId: c.id, verdict, reason })}
                      onToggleCompare={() => {
                        const next = compareIds.includes(c.id)
                          ? compareIds.filter((id) => id !== c.id)
                          : [...compareIds, c.id].slice(0, 4);
                        setCompare.mutate(next);
                      }}
                      onRegret={() => void openRegret(c.id)}
                      onCorrectLearning={(learned) => correctLearning.mutate({ candidateId: c.id, learned })}
                      onRequestCity={() => personId && navigate({ to: "/people/$personId", params: { personId }, search: { tab: "profile" } })}
                    />
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* Gift Afterlife */}
          <TabsContent value="afterlife" className="pt-4">
            {candidates.length === 0 ? (
              <EmptyState title="Generate candidates first" description="Gift Afterlife compares how up to four candidates age over a year." />
            ) : !comparison ? (
              <Text color="tertiary">Forecasting…</Text>
            ) : (
              <AfterlifeTimeline
                comparison={comparison}
                onAssumptionsChange={changeAssumptions}
                onSaveWinner={(candidateId) => feedback.mutate({ candidateId, verdict: "save" })}
                winnerSaved={feedbackByCandidate.get(comparison.winnerId ?? "")?.verdict === "save"}
              />
            )}
          </TabsContent>

          {/* Bundle */}
          <TabsContent value="bundle" className="pt-4">
            <BundleBuilder
              sessionId={sessionId}
              candidates={candidates}
              budget={person?.profile.budget.total ?? 0}
              currency={currency}
              region={region}
              deliveryLocation={deliveryLocation}
              afterlifeComparison={comparison}
            />
          </TabsContent>
        </TabsRoot>
      </div>

      {/* Regret Test dialog */}
      <Dialog open={regret !== null} onOpenChange={(o) => !o && setRegret(null)} title="Regret Test" size="large">
        {regret ? <RegretPanel regret={regret} /> : null}
      </Dialog>

      {/* Idea composer result */}
      <Dialog open={ideaResult !== null} onOpenChange={(o) => !o && setIdeaResult(null)} title="Gift idea check" size="large">
        {ideaResult ? (
          <div className="flex flex-col gap-3">
            <Text variant="strong">{compactTitle(ideaResult.concept)}</Text>
            {ideaResult.score ? (
              <ScorePair
                fit={ideaResult.score.fit}
                confidence={ideaResult.score.confidence}
                fitReason={ideaResult.score.fitReason}
                confidenceReason={ideaResult.score.confidenceReason}
              />
            ) : null}
            {ideaResult.score && ideaResult.score.vetoes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {ideaResult.score.vetoes.map((v) => (
                  <Badge key={v.code} color={v.hard ? "red" : "orange"}>
                    {v.label}
                  </Badge>
                ))}
              </div>
            ) : null}
            <Callout color="secondary">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 shrink-0" />
                <Text variant="small">
                  This is a quick read against confirmed clues and budget. Add clues to sharpen it.
                </Text>
              </div>
            </Callout>
          </div>
        ) : null}
      </Dialog>
    </ScrollArea>
  );
}

function noticeFor(usedFallback?: boolean, blocked?: string, fromCache?: boolean): string | null {
  if (blocked) return "AI wasn't available, so Afterwrap used its built-in logic (no credits spent). Try again anytime.";
  if (usedFallback) return "Built with Afterwrap's built-in logic — no AI credits used.";
  if (fromCache) return "Loaded from your saved results — no new credits used.";
  return null;
}

function afterlifeScoreFor(comparison: AfterlifeComparison | null | undefined, candidateId: string): number | undefined {
  return comparison?.forecasts.find((f) => f.candidateId === candidateId)?.afterlifeScore;
}

function pickWinner(included: Candidate[], comparison: AfterlifeComparison | null | undefined): Candidate | null {
  if (included.length === 0) return null;
  const withAfterlife = included
    .map((c) => ({ c, score: afterlifeScoreFor(comparison, c.id) }))
    .filter((x): x is { c: Candidate; score: number } => x.score !== undefined);
  if (withAfterlife.length > 0) {
    const max = Math.max(...withAfterlife.map((x) => x.score));
    const tied = withAfterlife.filter((x) => x.score === max);
    if (tied.length === 1) return tied[0].c;
  }
  // Tied/missing afterlife scores: fall back to the best fit score among accepted items.
  return [...included].sort((a, b) => (b.score?.fit ?? 0) - (a.score?.fit ?? 0))[0];
}

function winReasonFor(winner: Candidate, comparison: AfterlifeComparison | null | undefined): string {
  if (comparison?.winnerId === winner.id && comparison.winnerReasons[0]) return comparison.winnerReasons[0];
  const score = afterlifeScoreFor(comparison, winner.id);
  if (score !== undefined) return `Best long-term Gift Afterlife score among your selected items (${Math.round(score)}/100).`;
  if (winner.score?.fitReason) return winner.score.fitReason;
  return "Best fit score among your selected items.";
}

function planSummary(winner: Candidate, addOns: Candidate[], total: number, currency: string): string {
  const winnerTitle = compactTitle(winner.concept);
  const addOnLine = addOns.length > 0 ? ` plus ${addOns.length} bundle add-on${addOns.length > 1 ? "s" : ""}` : "";
  return `You picked ${winnerTitle}${addOnLine} for ${formatCurrency(total, currency)} total.`;
}

function bundleRank(c: Candidate, afterlifeComparison?: AfterlifeComparison | null): number {
  return afterlifeScoreFor(afterlifeComparison, c.id) ?? c.score?.fit ?? 0;
}

function sortForBundle(candidates: Candidate[], afterlifeComparison?: AfterlifeComparison | null): Candidate[] {
  return [...candidates].sort((a, b) => {
    const aVetoed = a.score?.vetoes.some((v) => v.hard) ?? false;
    const bVetoed = b.score?.vetoes.some((v) => v.hard) ?? false;
    if (aVetoed !== bVetoed) return aVetoed ? 1 : -1;
    return bundleRank(b, afterlifeComparison) - bundleRank(a, afterlifeComparison);
  });
}

function bundleReasonFor(c: Candidate, afterlifeComparison?: AfterlifeComparison | null): string {
  const hardVeto = c.score?.vetoes.find((v) => v.hard);
  if (hardVeto) return `Ranked lower: ${hardVeto.label}.`;
  const afterlife = afterlifeScoreFor(afterlifeComparison, c.id);
  if (afterlife !== undefined) return `Ranked by Gift Afterlife score: ${Math.round(afterlife)}/100.`;
  const fit = c.score?.fit ?? 0;
  if (c.score?.withinBudget && fit >= 70) return "Strong fit within budget.";
  return `Ranked by Fit score: ${fit}/100.`;
}

function BundleBuilder({
  sessionId,
  candidates,
  budget,
  currency,
  region,
  deliveryLocation,
  afterlifeComparison,
}: {
  sessionId: string;
  candidates: Candidate[];
  budget: number;
  currency: string;
  region: string;
  deliveryLocation?: string;
  afterlifeComparison?: AfterlifeComparison | null;
}) {
  const qc = useQueryClient();
  const [included, setIncluded] = useState<Set<string>>(new Set());
  const [actualPrices, setActualPrices] = useState<Record<string, number | undefined>>({});
  const [showFinish, setShowFinish] = useState(false);
  const [finalized, setFinalized] = useState(false);

  const finalize = useMutation({
    mutationFn: (input: Parameters<typeof api.session.finalizePlan>[0]) => api.session.finalizePlan(input),
    onSuccess: () => {
      setFinalized(true);
      qc.invalidateQueries({ queryKey: queryKeys.history });
    },
  });

  if (candidates.length === 0) {
    return <EmptyState title="No candidates yet" description="Generate candidates to build a bundle within budget." />;
  }

  const sortedCandidates = sortForBundle(candidates, afterlifeComparison);

  function costFor(c: Candidate): number {
    return actualPrices[c.id] ?? conservativeEstimate(c);
  }

  // Google link built from the CURRENT city/region — null for a local
  // experience with no city yet (caller offers "Add city" instead).
  function searchUrlFor(c: Candidate): string | null {
    return buildGoogleSearchUrl(c.searchTerms, region, c.attributes.form, deliveryLocation);
  }

  const includedCandidates = candidates.filter((c) => included.has(c.id));
  const total = includedCandidates.reduce((sum, c) => sum + costFor(c), 0);
  const remaining = budget - total;
  const winner = pickWinner(includedCandidates, afterlifeComparison);
  const addOns = winner ? includedCandidates.filter((c) => c.id !== winner.id) : [];

  function toggle(id: string) {
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Fill within budget using the SAME ranking the list shows (hard-vetoed items
  // excluded, then Gift Afterlife score when available else Fit), honoring the
  // actual prices entered, and never letting the running total exceed the budget.
  function autoFill() {
    const next = new Set<string>();
    let running = 0;
    for (const c of sortedCandidates) {
      if (c.score && c.score.vetoes.some((v) => v.hard)) continue;
      const cost = costFor(c);
      if (running + cost <= budget) {
        next.add(c.id);
        running += cost;
      }
    }
    setIncluded(next);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between rounded-card bg-well p-4">
        <div className="flex flex-col">
          <Text variant="small" color="secondary">
            Bundle total
          </Text>
          <Text variant="heading2" className="tabular-nums">
            {formatCurrency(total, currency)}
          </Text>
        </div>
        <div className="flex flex-col text-right">
          <Text variant="small" color="secondary">
            Remaining
          </Text>
          <Text variant="heading2" className="tabular-nums" color={remaining < 0 ? "red" : "primary"}>
            {formatCurrency(remaining, currency)}
          </Text>
        </div>
        <Button variant="filled" onClick={autoFill}>
          Fill within budget
        </Button>
      </div>

      {remaining < 0 ? <Callout color="orange">This bundle is over budget. Remove an item or raise the budget.</Callout> : null}

      <div className="flex flex-col gap-2">
        {sortedCandidates.map((c, i) => (
          <div key={c.id} className="flex items-center gap-3 rounded-card border border-separator p-3">
            <label className="flex flex-1 min-w-0 items-center gap-3">
              <Checkbox checked={included.has(c.id)} onCheckedChange={() => toggle(c.id)} />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <Text variant="mini" color="tertiary" className="tabular-nums shrink-0">
                    #{i + 1}
                  </Text>
                  <Text variant="small-strong" truncate>
                    {compactTitle(c.concept)}
                  </Text>
                </div>
                <Text variant="mini" color="tertiary" truncate>
                  {bundleReasonFor(c, afterlifeComparison)}
                </Text>
                <Text variant="mini" color="tertiary">
                  {formatCurrency(c.attributes.estimatedCostMin, currency)}–
                  {formatCurrency(c.attributes.estimatedCostMax, currency)} estimate
                </Text>
              </div>
            </label>
            {included.has(c.id) ? (
              <div className="w-32 shrink-0">
                <NumberInput
                  value={actualPrices[c.id] ?? null}
                  onValueChange={(v) => setActualPrices((prev) => ({ ...prev, [c.id]: v ?? undefined }))}
                  min={0}
                  step={10}
                  placeholder="Actual price"
                />
              </div>
            ) : (
              <Text variant="small-strong" className="tabular-nums shrink-0">
                {formatCurrency(conservativeEstimate(c), currency)}
              </Text>
            )}
          </div>
        ))}
      </div>

      {includedCandidates.length > 0 ? (
        <Button
          variant="filled"
          className="self-end"
          disabled={finalize.isPending}
          onClick={() => {
            setShowFinish(true);
            if (winner) {
              finalize.mutate({
                sessionId,
                winnerConcept: winner.concept,
                winnerReason: winReasonFor(winner, afterlifeComparison),
                addOns: addOns.map((c) => ({
                  concept: c.concept,
                  cost: costFor(c),
                  merchantUrl: searchUrlFor(c) ?? undefined,
                })),
                total,
                merchantUrl: searchUrlFor(winner) ?? undefined,
              });
            }
          }}
        >
          {finalized ? "Update gift plan" : "Finish gift plan"}
        </Button>
      ) : null}

      {showFinish ? (
        includedCandidates.length === 0 ? (
          <EmptyState title="Select at least one item" description="Choose a bundle item above to see your final gift plan." />
        ) : winner ? (
          <div className="flex flex-col gap-3 rounded-card border border-separator p-4">
            <div className="flex items-center gap-2">
              <Trophy className="size-4 text-support-green" />
              <Text variant="small" color="secondary" className="uppercase tracking-wide">
                Final Gift Plan
              </Text>
            </div>
            <div className="flex items-start justify-between gap-3 rounded-card border border-support-green-20 bg-support-green-5 p-3">
              <div className="min-w-0">
                <Badge color="green">Best Afterwrap Pick</Badge>
                <Text variant="heading2" className="mt-1.5 block" truncate>
                  {compactTitle(winner.concept)}
                </Text>
              </div>
              <Text variant="small-strong" className="shrink-0 tabular-nums">
                {formatCurrency(costFor(winner), currency)}
              </Text>
            </div>
            <Text variant="small" color="secondary">
              {planSummary(winner, addOns, total, currency)}
            </Text>
            {addOns.length > 0 ? (
              <div className="flex flex-col gap-1">
                <Text variant="small" color="secondary">
                  Bundle add-ons
                </Text>
                <div className="flex flex-wrap gap-1.5">
                  {addOns.map((c) => (
                    <Badge key={c.id}>{compactTitle(c.concept)}</Badge>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="flex items-center justify-between rounded-card bg-well p-3">
              <div className="flex flex-col">
                <Text variant="small" color="secondary">
                  Total
                </Text>
                <Text variant="heading2" className="tabular-nums">
                  {formatCurrency(total, currency)}
                </Text>
              </div>
              <div className="flex flex-col text-right">
                <Text variant="small" color="secondary">
                  Remaining
                </Text>
                <Text variant="heading2" className="tabular-nums" color={remaining < 0 ? "red" : "primary"}>
                  {formatCurrency(remaining, currency)}
                </Text>
              </div>
            </div>
            <Callout color="secondary">
              <Text variant="small">{winReasonFor(winner, afterlifeComparison)}</Text>
            </Callout>
            <div className="flex flex-col gap-2">
              <Text variant="small" color="secondary">
                Find it
              </Text>
              <div className="flex flex-col gap-1.5">
                {[winner, ...addOns].map((c) => {
                  const url = searchUrlFor(c);
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-2">
                      <Text variant="small" truncate>
                        {compactTitle(c.concept)}
                      </Text>
                      {url ? (
                        <Button size="small" variant="filled" className="shrink-0" onClick={() => openExternal(url)}>
                          <ExternalLink className="size-3.5" /> Search on Google
                        </Button>
                      ) : (
                        <Text variant="mini" color="tertiary" className="shrink-0">
                          Add a city to search
                        </Text>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              {finalized ? (
                <Text variant="small" color="secondary">
                  ✓ Saved to Gift History
                </Text>
              ) : (
                <span />
              )}
              <Button variant="transparent" onClick={() => setShowFinish(false)}>
                Done
              </Button>
            </div>
          </div>
        ) : null
      ) : null}
    </div>
  );
}
