import type { CurrentUser } from "@/server/auth/session";
import type { WorkspaceContext } from "@/server/workspaces/context";
import { Sidebar } from "./sidebar";
import { ShellShortcuts } from "./sidebar-toggle";

/** The frame around every signed-in page: sidebar on the left, the page on the right. */
export function AppShell({
  user,
  workspace,
  children,
}: {
  user: CurrentUser;
  workspace: WorkspaceContext;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-s1 text-fg">
      <Sidebar user={user} workspace={workspace} />
      <main className="@container flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
      <ShellShortcuts />
    </div>
  );
}
