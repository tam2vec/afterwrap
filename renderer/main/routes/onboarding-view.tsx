// First-launch experience: three starting paths + the deterministic Maya Awards
// demo. Editorial, full-bleed, no ecommerce grid.

import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ScrollArea, Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import { Gift, PencilLine, RotateCcw, ScanSearch, Zap } from "lucide-react";

import { api, queryKeys } from "../lib/api";
import { detectRegion } from "../lib/format";
import { CreateRecipientDialog } from "../../components/create-recipient-dialog";

type Mode = "quick" | "deep" | "idea";

const PATHS: { mode: Mode; icon: typeof Zap; title: string; desc: string }[] = [
  { mode: "quick", icon: Zap, title: "Quick Pick", desc: "Reach useful gift strategies in under 90 seconds." },
  { mode: "deep", icon: PencilLine, title: "Deep Gift", desc: "A short, adaptive interview to really understand them." },
  { mode: "idea", icon: ScanSearch, title: "Check an Idea", desc: "Have something in mind? See how it fits before you buy." },
];

export function OnboardingView() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [region, setRegion] = useState("US");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("deep");
  const [busy, setBusy] = useState(false);
  const people = useQuery({ queryKey: queryKeys.people, queryFn: api.people.list });
  const prefsQuery = useQuery({ queryKey: queryKeys.prefs, queryFn: api.prefs.get });

  // Detect region/currency from the Mac locale on first launch.
  useEffect(() => {
    void (async () => {
      const prefs = await api.prefs.get();
      if (prefs.region) {
        setRegion(prefs.region);
      } else {
        const detected = detectRegion();
        setRegion(detected);
        await api.prefs.set({ region: detected });
      }
    })();
  }, []);

  async function completeOnboarding() {
    await api.prefs.set({ onboardingComplete: true });
    qc.invalidateQueries({ queryKey: queryKeys.prefs });
  }

  async function onCreated(personId: string) {
    setDialogOpen(false);
    await completeOnboarding();
    if (mode === "deep") {
      navigate({ to: "/people/$personId", params: { personId } });
    } else {
      const session = await api.session.getOrCreate(personId);
      navigate({ to: "/studio/$sessionId", params: { sessionId: session.id } });
    }
  }

  async function runDemo() {
    setBusy(true);
    try {
      const { sessionId } = await api.demo.load();
      await completeOnboarding();
      qc.invalidateQueries();
      navigate({ to: "/studio/$sessionId", params: { sessionId } });
    } finally {
      setBusy(false);
    }
  }

  const recentPeople = people.data ?? [];
  const continueTarget = recentPeople.find((p) => p.id === prefsQuery.data?.activeRecipientId) ?? recentPeople[0];

  async function continueLastPlan() {
    if (!continueTarget) return;
    const session = await api.session.getOrCreate(continueTarget.id);
    navigate({ to: "/studio/$sessionId", params: { sessionId: session.id } });
  }

  // Returning user: show a dashboard instead of the first-time paths.
  if (recentPeople.length > 0) {
    return (
      <ScrollArea className="h-full" viewportClassName="px-6">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center gap-8 py-20">
          <div className="flex flex-col gap-3">
            <Text variant="heading1">Welcome back.</Text>
            <Text variant="large" color="secondary">
              Pick up where you left off, or start a fresh gift plan.
            </Text>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {continueTarget ? (
              <button
                type="button"
                onClick={continueLastPlan}
                className={cn(
                  "flex flex-col gap-2 rounded-card bg-well p-5 text-left transition-colors",
                  "hover:bg-control-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
                )}
              >
                <RotateCcw className="size-5 text-[var(--accent)]" />
                <Text variant="strong">Continue last gift plan</Text>
                <Text variant="small" color="secondary">
                  Pick up {continueTarget.name}'s plan
                </Text>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setMode("deep");
                setDialogOpen(true);
              }}
              className={cn(
                "flex flex-col gap-2 rounded-card bg-well p-5 text-left transition-colors",
                "hover:bg-control-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
              )}
            >
              <PencilLine className="size-5 text-[var(--accent)]" />
              <Text variant="strong">Start a new gift plan</Text>
              <Text variant="small" color="secondary">
                Add a recipient and begin a new plan.
              </Text>
            </button>
            <button
              type="button"
              onClick={runDemo}
              disabled={busy}
              className={cn(
                "flex flex-col gap-2 rounded-card bg-well p-5 text-left transition-colors",
                "hover:bg-control-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
              )}
            >
              <Gift className="size-5 text-[var(--accent)]" />
              <Text variant="strong">{busy ? "Loading demo…" : "Run the Awards demo"}</Text>
              <Text variant="small" color="secondary">
                See the deterministic Maya sample recipient.
              </Text>
            </button>
          </div>

          {recentPeople.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-card border border-separator p-4">
              <Text variant="small" color="secondary">
                Recent recipients
              </Text>
              {recentPeople.slice(0, 5).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate({ to: "/people/$personId", params: { personId: p.id } })}
                  className="flex items-center justify-between rounded-md p-2 text-left transition-colors hover:bg-control-subtle"
                >
                  <Text variant="small-strong">{p.name}</Text>
                  <Text variant="mini" color="tertiary">
                    {p.relationship}
                  </Text>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <CreateRecipientDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          defaultRegion={region}
          onCreated={onCreated}
        />
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="h-full" viewportClassName="px-6">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center gap-8 py-20">
        <div className="flex flex-col gap-3">
          <Text variant="heading1">Choose the gift they'll still love after the birthday.</Text>
          <Text variant="large" color="secondary">
            Most gift apps predict the reaction when someone opens a present. Afterwrap helps predict what happens
            after.
          </Text>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {PATHS.map((p) => {
            const Icon = p.icon;
            return (
              <button
                key={p.mode}
                type="button"
                onClick={() => {
                  setMode(p.mode);
                  setDialogOpen(true);
                }}
                className={cn(
                  "flex flex-col gap-2 rounded-card bg-well p-5 text-left transition-colors",
                  "hover:bg-control-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
                )}
              >
                <Icon className="size-5 text-[var(--accent)]" />
                <Text variant="strong">{p.title}</Text>
                <Text variant="small" color="secondary">
                  {p.desc}
                </Text>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-3 rounded-card border border-separator p-5">
          <div className="flex items-center gap-2">
            <Gift className="size-5 text-[var(--accent)]" />
            <Text variant="strong">See it in action with Maya</Text>
          </div>
          <Text variant="small" color="secondary">
            A complete sample recipient — birthday in 12 days, recently into pottery, small apartment, ₹3,000 budget.
            Watch the pottery workshop win Gift Afterlife for reasons you can edit. No personal data needed.
          </Text>
          <div className="flex items-center gap-2">
            <Button variant="accent" onClick={runDemo} disabled={busy}>
              {busy ? "Loading demo…" : "Run the Awards demo"}
            </Button>
            <Button
              variant="transparent"
              onClick={async () => {
                await completeOnboarding();
                navigate({ to: "/occasions" });
              }}
            >
              Skip for now
            </Button>
          </div>
        </div>
      </div>

      <CreateRecipientDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultRegion={region}
        onCreated={onCreated}
      />
    </ScrollArea>
  );
}
