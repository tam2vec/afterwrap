// Compact recipient profile editor. Progressive disclosure via collapsible
// sections. Never asks for sensitive traits (body size, health, religion,
// sexuality, pregnancy, income) — only what the giver knows or can enter.

import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Callout,
  CollapsibleChevron,
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
  Field,
  FieldGroup,
  Input,
  NumberInput,
  SegmentedControl,
  SegmentedControlItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Slider,
  Text,
} from "@glaze/core/components";
import { toast } from "@glaze/core/components";
import { Info } from "lucide-react";

import type { OccasionType, PersonWithReadiness, Profile } from "@main/services/types";
import { api, queryKeys } from "../main/lib/api";
import { DISPOSITION_SPECTRA, OCCASION_OPTIONS } from "../main/lib/constants";
import { daysLabel } from "../main/lib/format";
import { TagInput } from "./tag-input";

// The occasion whose date drives urgency/timing — the soonest one on file.
function nextOccasionOf(person: PersonWithReadiness) {
  return [...person.occasions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
}

function daysFrom(dateStr: string): number {
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86_400_000);
}

export function ProfileEditor({ person }: { person: PersonWithReadiness }) {
  const qc = useQueryClient();
  const [profile, setProfile] = useState<Profile>(person.profile);
  const [city, setCity] = useState(person.recipient.deliveryLocation ?? "");

  // Occasion editing — bind to the soonest occasion on file (or a fresh one).
  const occ = nextOccasionOf(person);
  const [occasionId] = useState<string | undefined>(occ?.id);
  const [occasionType, setOccasionType] = useState<OccasionType>(occ?.type ?? "birthday");
  const [occasionDate, setOccasionDate] = useState<string>(
    (occ?.date ?? new Date(Date.now() + 14 * 86_400_000).toISOString()).slice(0, 10),
  );
  const [ageTurning, setAgeTurning] = useState<number | null>(occ?.ageTurning ?? null);
  const [customLabel, setCustomLabel] = useState<string>(occ?.label ?? "");

  const save = useMutation({
    mutationFn: async () => {
      // Update recipient city if changed
      if (city.trim() !== (person.recipient.deliveryLocation ?? "")) {
        await api.people.updateRecipient(person.recipient.id, { deliveryLocation: city.trim() || undefined });
      }
      await api.people.upsertOccasion(person.recipient.id, {
        id: occasionId,
        type: occasionType,
        date: new Date(occasionDate).toISOString(),
        ageTurning: occasionType === "birthday" && ageTurning ? ageTurning : undefined,
        label: occasionType === "custom" ? customLabel.trim() || undefined : undefined,
      });
      return api.people.updateProfile(person.recipient.id, profile);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.person(person.recipient.id) });
      qc.invalidateQueries({ queryKey: queryKeys.people });
      // Occasion / budget / city changes affect scoring → let studio sessions
      // recompute their "recommendations changed" state.
      qc.invalidateQueries({ queryKey: ["session"] });
      toast.success("Profile saved");
    },
  });

  const occasionDays = daysFrom(occasionDate);

  const disp = profile.dispositions as unknown as Record<string, number>;
  const setDisp = (key: string, value: number) =>
    setProfile((p) => ({ ...p, dispositions: { ...p.dispositions, [key]: value } }));
  const setWorld = (key: keyof Profile["world"], value: string[]) =>
    setProfile((p) => ({ ...p, world: { ...p.world, [key]: value } }));
  const setTaste = (key: keyof Profile["taste"], value: string[]) =>
    setProfile((p) => ({ ...p, taste: { ...p.taste, [key]: value } }));
  const setRel = (key: keyof Profile["relationshipContext"], value: string[]) =>
    setProfile((p) => ({ ...p, relationshipContext: { ...p.relationshipContext, [key]: value } }));

  return (
    <div className="flex flex-col gap-1">
      <Callout color="secondary" className="mb-2">
        <div className="flex items-start gap-2">
          <Info className="size-4 shrink-0 mt-0.5" />
          <Text variant="small">
            Used for recommendations: budget, city, occasion date, gift preferences, anti-gifts, and confirmed clues.
          </Text>
        </div>
      </Callout>

      <Section title="Occasion" defaultOpen>
        <FieldGroup>
          <Field label="Occasion type">
            <Select value={occasionType} onValueChange={(v) => setOccasionType(v as OccasionType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OCCASION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            label="Event date"
            hint={occasionDays >= 0 ? daysLabel(occasionDays) : "That date has passed"}
          >
            <Input type="date" value={occasionDate} onChange={(e) => setOccasionDate(e.target.value)} />
          </Field>
          {occasionType === "birthday" ? (
            <Field label="Turning" hint="Optional">
              <NumberInput value={ageTurning} onValueChange={setAgeTurning} min={1} max={120} unit="yrs" />
            </Field>
          ) : null}
          {occasionType === "custom" ? (
            <Field label="Custom label" hint="Optional">
              <Input
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="e.g. Retirement party"
              />
            </Field>
          ) : null}
        </FieldGroup>
      </Section>

      <Separator />

      <Section title="Budget & location" defaultOpen>
        <FieldGroup>
          <Field label="Total budget">
            <NumberInput
              value={profile.budget.total}
              onValueChange={(v) => setProfile((p) => ({ ...p, budget: { ...p.budget, total: v ?? 0 } }))}
              min={0}
              step={100}
            />
          </Field>
          <Field label="Already allocated">
            <NumberInput
              value={profile.budget.allocated}
              onValueChange={(v) => setProfile((p) => ({ ...p, budget: { ...p.budget, allocated: v ?? 0 } }))}
              min={0}
              step={100}
            />
          </Field>
          <Field label="Prefer">
            <SegmentedControl
              value={profile.budget.mode}
              onValueChange={(v) => setProfile((p) => ({ ...p, budget: { ...p.budget, mode: v as Profile["budget"]["mode"] } }))}
            >
              <SegmentedControlItem value="one-big">One standout</SegmentedControlItem>
              <SegmentedControlItem value="bundle">A bundle</SegmentedControlItem>
            </SegmentedControl>
          </Field>
          <Field label="City" hint="For finding local experiences and services">
            <Input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Mumbai, Bangalore"
            />
          </Field>
        </FieldGroup>
      </Section>

      <Separator />

      <Section title="How they relate to gifts">
        <div className="flex flex-col gap-4 pt-1">
          {DISPOSITION_SPECTRA.map((s) => (
            <div key={s.key} className="flex flex-col gap-1.5">
              <Text variant="small-strong">{s.label}</Text>
              <Slider
                value={[disp[s.key] ?? 50]}
                onValueChange={(v) => setDisp(s.key, v[0])}
                min={0}
                max={100}
                step={5}
              />
              <div className="flex justify-between">
                <Text variant="mini" color="tertiary">
                  {s.left}
                </Text>
                <Text variant="mini" color="tertiary">
                  {s.right}
                </Text>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Separator />

      <Section title="Their world">
        <div className="flex flex-col gap-3 pt-1">
          <TagInput label="Hobbies & interests" values={profile.world.hobbies} onChange={(v) => setWorld("hobbies", v)} />
          <TagInput label="New interests / recent changes" values={profile.world.newInterests} onChange={(v) => setWorld("newInterests", v)} />
          <TagInput label="Music, film, games, fandoms" values={profile.world.mediaFandoms} onChange={(v) => setWorld("mediaFandoms", v)} />
          <TagInput label="Uses often" values={profile.world.frequentObjects} onChange={(v) => setWorld("frequentObjects", v)} />
          <TagInput label="Wearing out / obsolete" values={profile.world.wornOutObjects} onChange={(v) => setWorld("wornOutObjects", v)} />
          <TagInput label="Would enjoy but won't buy themselves" values={profile.world.wouldEnjoyWontBuy} onChange={(v) => setWorld("wouldEnjoyWontBuy", v)} />
        </div>
      </Section>

      <Separator />

      <Section title="Taste">
        <div className="flex flex-col gap-3 pt-1">
          <TagInput label="Colours" values={profile.taste.colours} onChange={(v) => setTaste("colours", v)} />
          <TagInput label="Materials" values={profile.taste.materials} onChange={(v) => setTaste("materials", v)} />
          <TagInput label="Styles" values={profile.taste.styles} onChange={(v) => setTaste("styles", v)} />
          <TagInput label="Sizes (only what you know)" values={profile.taste.sizes} onChange={(v) => setTaste("sizes", v)} placeholder="e.g. M, UK 8" />
        </div>
      </Section>

      <Separator />

      <Section title="Between you">
        <div className="flex flex-col gap-3 pt-1">
          <TagInput label="Shared memories" values={profile.relationshipContext.sharedMemories} onChange={(v) => setRel("sharedMemories", v)} />
          <TagInput label="Inside jokes" values={profile.relationshipContext.insideJokes} onChange={(v) => setRel("insideJokes", v)} />
          <TagInput label="Anti-gifts (never give)" values={profile.relationshipContext.antiGifts} onChange={(v) => setRel("antiGifts", v)} />
          <TagInput label="Already owns" values={profile.relationshipContext.alreadyOwned} onChange={(v) => setRel("alreadyOwned", v)} />
        </div>
      </Section>

      <div className="sticky bottom-0 mt-2 flex justify-end bg-[var(--bg)]/80 py-2">
        <Button variant="accent" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </div>
  );
}

function Section({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <CollapsibleRoot defaultOpen={defaultOpen}>
      <CollapsibleTrigger variant="section">
        <CollapsibleChevron /> {title}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="pb-3">{children}</div>
      </CollapsibleContent>
    </CollapsibleRoot>
  );
}
