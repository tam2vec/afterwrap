// Global AI-availability notice. Afterwrap stays fully usable with AI off, so
// this is a calm informational callout, not a blocker.

import { useQuery } from "@tanstack/react-query";
import { Button, Callout } from "@glaze/core/components";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";

import { api, queryKeys } from "../main/lib/api";

export function AiStatusBanner() {
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: queryKeys.prefs, queryFn: api.prefs.get });

  if (!prefs.data || prefs.data.aiEnabled) return null;

  return (
    <Callout
      color="blue"
      icon={<Sparkles className="size-4" />}
      actions={
        <Button
          size="small"
          variant="filled"
          onClick={async () => {
            await api.prefs.set({ aiEnabled: true });
            qc.invalidateQueries({ queryKey: queryKeys.prefs });
          }}
        >
          Turn on AI
        </Button>
      }
    >
      AI is off. Profiles, budgeting, strategies, the Afterlife forecast, and the demo all still work.
    </Callout>
  );
}
