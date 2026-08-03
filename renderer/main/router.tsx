import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Navigate,
} from "@tanstack/react-router";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { ErrorBoundaryView, Text } from "@glaze/core/components";

import { RootView } from "./root-view";
import { AppShell } from "./app-shell";
import { api, queryKeys } from "./lib/api";
import { OnboardingView } from "./routes/onboarding-view";
import { OccasionsView } from "./routes/occasions-view";
import { PeopleView } from "./routes/people-view";
import { PersonDetailView } from "./routes/person-detail-view";
import { StudioView } from "./routes/studio-view";
import { SavedView } from "./routes/saved-view";
import { HistoryView } from "./routes/history-view";

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootView,
  errorComponent: ErrorBoundaryView,
  notFoundComponent: () => (
    <div className="flex h-screen flex-col items-center justify-center">
      <div className="drag-region fixed top-0 left-0 right-0 h-13" />
      <Text color="secondary">Page not found</Text>
    </div>
  ),
});

function IndexRedirect() {
  const prefs = useQuery({ queryKey: queryKeys.prefs, queryFn: api.prefs.get });
  if (prefs.isLoading || !prefs.data) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Text color="tertiary">Loading Afterwrap…</Text>
      </div>
    );
  }
  return <Navigate to="/onboarding" />;
}

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: IndexRedirect });

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  component: OnboardingView,
  staticData: { title: "Welcome" },
});

const shellRoute = createRoute({ getParentRoute: () => rootRoute, id: "shell", component: AppShell });

const occasionsRoute = createRoute({ getParentRoute: () => shellRoute, path: "/occasions", component: OccasionsView });
const peopleRoute = createRoute({ getParentRoute: () => shellRoute, path: "/people", component: PeopleView });
const personRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/people/$personId",
  component: PersonDetailView,
  validateSearch: (s: Record<string, unknown>): { tab?: "interview" | "profile" | "clues" } => {
    const tab = s.tab;
    return tab === "profile" || tab === "clues" || tab === "interview" ? { tab } : {};
  },
});
const studioRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: "/studio/$sessionId",
  component: StudioView,
});
const savedRoute = createRoute({ getParentRoute: () => shellRoute, path: "/saved", component: SavedView });
const historyRoute = createRoute({ getParentRoute: () => shellRoute, path: "/history", component: HistoryView });

const routeTree = rootRoute.addChildren([
  indexRoute,
  onboardingRoute,
  shellRoute.addChildren([occasionsRoute, peopleRoute, personRoute, studioRoute, savedRoute, historyRoute]),
]);

const queryClient = new QueryClient();

const router = createRouter({
  routeTree,
  history: createMemoryHistory(),
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  context: { queryClient },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    title?: string;
    component?: unknown;
  }
}

export { router, queryClient };
