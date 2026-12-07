import { Suspense } from "react";
import { AppShell } from "@/features/shell/app-shell";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";

// Entering the app from outside (the sign-in page, an invitation) may wait for who you are. Moving
// between the pages below this layout is still checked, in development, for showing something at once.
export const instant = false;

/**
 * The signed-in app: the sidebar, search, quick-add and the rest of the shell live here, once, so
 * moving between pages only swaps the page area (each page shows `loading.tsx` while it loads)
 * and the sidebar stays put. The shell is dynamic (who you are, which Workspace), hence the
 * boundary; its fallback is a plain page-colored screen so the first load never flashes.
 */
async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  return (
    <AppShell user={user} workspace={workspace}>
      {children}
    </AppShell>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="h-dvh w-screen bg-s1" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
