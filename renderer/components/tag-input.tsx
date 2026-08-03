// Small chip editor for list-valued profile fields (hobbies, colours, anti-gifts).

import { useState } from "react";
import { Badge, Input, Text } from "@glaze/core/components";
import { X } from "lucide-react";

export function TagInput({
  label,
  values,
  onChange,
  placeholder,
}: {
  label?: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");

  function add() {
    const v = draft.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setDraft("");
  }

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <Text variant="small-strong" color="secondary">
          {label}
        </Text>
      ) : null}
      {values.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {values.map((v) => (
            <Badge key={v} asChild>
              <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="flex items-center gap-1">
                {v}
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
      <Input
        size="small"
        value={draft}
        placeholder={placeholder ?? "Add and press Enter"}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}
