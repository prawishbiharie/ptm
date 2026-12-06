import { Suspense } from "react";
import { Check } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/features/shell/app-shell";
import { ShowSidebarButton } from "@/features/shell/sidebar-toggle";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "My Tasks · PTM" };

async function MyTasks() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);

  return (
    <AppShell user={user} workspace={workspace}>
      <header className="flex-none border-b border-line px-8 pb-4 pt-6 @max-[600px]:px-5">
        <div className="flex items-center gap-3">
          <ShowSidebarButton className="-ml-2" />
          <h1 className="text-xl font-medium text-fg">My Tasks</h1>
        </div>
      </header>
      <EmptyState icon={<Check size={22} strokeWidth={1.75} aria-hidden="true" />} title="All clear" description="Tasks assigned to you will show up here." />
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <MyTasks />
    </Suspense>
  );
}
