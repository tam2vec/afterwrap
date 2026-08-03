// Shared dialog to create a recipient with a first occasion and budget.
// Anniversaries/weddings capture two people for one shared gift. Region/currency
// default from the Mac locale but stay editable per recipient; the regional
// currency symbol is shown throughout.

import { useState } from "react";
import {
  Dialog,
  Field,
  FieldGroup,
  Input,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@glaze/core/components";

import { api, type CreatePersonInput } from "../main/lib/api";
import { OCCASION_OPTIONS, RELATIONSHIP_OPTIONS } from "../main/lib/constants";
import { currencyForRegion, currencySymbol, daysLabel, REGION_CODES } from "../main/lib/format";
import type { OccasionType } from "@main/services/types";

function defaultOccasionDate(): string {
  return new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
}

function daysFrom(dateStr: string): number {
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86_400_000);
}

export function CreateRecipientDialog({
  open,
  onOpenChange,
  defaultRegion,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultRegion: string;
  onCreated: (personId: string) => void;
}) {
  const [name, setName] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [relationship, setRelationship] = useState("close-friend");
  const [region, setRegion] = useState(defaultRegion);
  const [occasionType, setOccasionType] = useState<OccasionType>("birthday");
  const [date, setDate] = useState(defaultOccasionDate());
  const [ageTurning, setAgeTurning] = useState<number | null>(null);
  const [budget, setBudget] = useState<number | null>(null);

  const isCouple = occasionType === "anniversary" || occasionType === "wedding";
  const days = daysFrom(date);
  const symbol = currencySymbol(currencyForRegion(region));

  async function submit() {
    const input: CreatePersonInput = {
      name: name.trim() || "New recipient",
      partnerName: isCouple ? partnerName.trim() || undefined : undefined,
      relationship,
      region,
      currency: currencyForRegion(region),
      occasion: {
        type: occasionType,
        date: new Date(date).toISOString(),
        ageTurning: occasionType === "birthday" && ageTurning ? ageTurning : undefined,
      },
      budgetTotal: budget ?? undefined,
    };
    const person = await api.people.create(input);
    onCreated(person.recipient.id);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a recipient"
      description="Just the essentials — you can deepen the profile next."
      confirmLabel="Create"
      confirmDisabled={name.trim().length === 0 || (isCouple && partnerName.trim().length === 0)}
      onConfirm={submit}
      size="large"
    >
      <FieldGroup>
        <Field label="Occasion">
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

        <Field label={isCouple ? "First person" : "Name"}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arjun" autoFocus />
        </Field>
        {isCouple ? (
          <Field label="Second person" description="One shared gift for both">
            <Input value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder="e.g. Priya" />
          </Field>
        ) : null}

        <Field label="Relationship">
          <Select value={relationship} onValueChange={setRelationship}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RELATIONSHIP_OPTIONS.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Date" description={days >= 0 ? `${daysLabel(days)}` : "That date has passed"}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>

        {occasionType === "birthday" ? (
          <Field label="Turning" description="Optional">
            <NumberInput value={ageTurning} onValueChange={setAgeTurning} min={1} max={120} unit="yrs" />
          </Field>
        ) : null}

        <Field label="Region" description={`Currency: ${symbol} (${currencyForRegion(region)})`}>
          <Select value={region} onValueChange={setRegion}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REGION_CODES.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Total budget">
          <NumberInput value={budget} onValueChange={setBudget} min={0} step={100} unit={symbol} />
        </Field>
      </FieldGroup>

      <Text variant="mini" color="tertiary" className="mt-2 block">
        You can edit everything — including region and currency — anytime.
      </Text>
    </Dialog>
  );
}
