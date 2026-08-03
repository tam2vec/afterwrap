// The main app shell: a Mac split view with the five-section sidebar. Onboarding
// renders outside this shell (full-bleed).

import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Button,
  Sidebar,
  SidebarFooter,
  SidebarList,
  SidebarListItem,
  SplitView,
  Text,
} from "@glaze/core/components";
import { CalendarHeart, Gift, History, Home, Lightbulb, Users, Wand2 } from "lucide-react";

import { api } from "./lib/api";

const NAV = [
  { key: "home", label: "Home", icon: Home, to: "/onboarding" },
  { key: "occasions", label: "Occasions", icon: CalendarHeart, to: "/occasions" },
  { key: "people", label: "People", icon: Users, to: "/people" },
  { key: "studio", label: "Gift Studio", icon: Wand2, to: "studio" },
  { key: "saved", label: "Saved Ideas", icon: Lightbulb, to: "/saved" },
  { key: "history", label: "Gift History", icon: History, to: "/history" },
] as const;

export function AppShell() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const activeKey =
    NAV.find((n) => n.to !== "studio" && pathname.startsWith(n.to))?.key ??
    (pathname.startsWith("/studio") ? "studio" : pathname.startsWith("/people") ? "people" : "occasions");

  async function openStudio() {
    const prefs = await api.prefs.get();
    if (prefs.activeRecipientId) {
      const session = await api.session.getOrCreate(prefs.activeRecipientId);
      navigate({ to: "/studio/$sessionId", params: { sessionId: session.id } });
    } else {
      navigate({ to: "/people" });
    }
  }

  return (
    <SplitView
      storageKey="afterwrap-main"
      sidebarSize={{ default: 232, min: 208, max: 300 }}
      sidebar={
        <Sidebar
          footer={
            <SidebarFooter>
              <Button variant="transparent" size="small" onClick={() => navigate({ to: "/onboarding" })}>
                <Gift className="size-4" /> Start a gift plan
              </Button>
            </SidebarFooter>
          }
        >
          <div className="px-2 pb-3 pt-1">
            <button type="button" onClick={() => navigate({ to: "/onboarding" })} className="block text-left">
              <Text variant="strong">Afterwrap</Text>
            </button>
            <Text variant="mini" color="tertiary" className="block">
              Gifts that last beyond the unwrapping.
            </Text>
          </div>
          <SidebarList>
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <SidebarListItem
                  key={item.key}
                  icon={<Icon className="size-4" />}
                  title={item.label}
                  selected={activeKey === item.key}
                  onClick={() => (item.to === "studio" ? openStudio() : navigate({ to: item.to }))}
                />
              );
            })}
          </SidebarList>
        </Sidebar>
      }
    >
      <Outlet />
    </SplitView>
  );
}
