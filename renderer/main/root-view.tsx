import { Outlet } from "@tanstack/react-router";
import * as React from "react";
import { Status } from "@glaze/core/components";
import { useTheme, useConnection, useEnvironment } from "@glaze/core/hooks";

export function RootView() {
  useTheme();

  const connectionQuery = useConnection();
  const environmentQuery = useEnvironment();

  React.useEffect(() => {
    return () => {
      window.glazeAPI?.glaze?.ipc?.disconnect();
    };
  }, []);

  return (
    <div className="h-full relative [&:not(:has([data-toolbar]))_.drag-region]:z-50">
      {/* Fallback drag region for toolbar-less views (e.g. onboarding). In views
          WITH a toolbar, the toolbar is the draggable titlebar, so this sits
          below the toolbar content (z-20) and must not intercept its buttons. */}
      <div className="drag-region fixed top-0 left-0 right-0 h-13 z-10" />
      <Outlet />

      <div className="flex flex-col items-end gap-1 mt-2 fixed bottom-12 right-2 z-50">
        {import.meta.env.DEV ? (
          <>
            {connectionQuery.error ? <Status variant="error">Backend disconnected</Status> : null}
            {environmentQuery.data ? null : <Status variant="error">Dev Server not found</Status>}
          </>
        ) : null}
      </div>
    </div>
  );
}
