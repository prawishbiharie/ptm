import { Suspense } from "react";
import { AppShell } from "@/features/shell/app-shell";
import { PageSkeleton } from "@/features/shell/page-skeleton";
import { ShellSkeleton } from "@/features/shell/shell-skeleton";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";

// Entering the app from outside (the sign-in page, an invitation) may wait for who you are. Moving
// between the pages below this layout is still checked, in development, for showing something at once.
export const instant = false;

/**
 * The signed-in app: the sidebar, search, quick-add and the rest of the shell live here, once, so
 * moving between pages only swaps the page area (the old page stays until the new one is ready; see the boundary below)
 * and the sidebar stays put. The shell is dynamic (who you are, which Workspace), hence the
 * boundary; its fallback is a skeleton of the sidebar and page, in the page colors, so the first load is never blank.
 */
async function Shell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  return (
    <AppShell user={user} workspace={workspace}>
      {/* One boundary for the page area, kept while pages change: a page the person moves to replaces the old one when it is ready (no
          skeleton and no wait for it), and a first load shows the skeleton. A boundary per page, which Next makes from a loading.tsx file,
          showed the skeleton at every first visit and held the page back for 300 ms after it. */}
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </AppShell>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
