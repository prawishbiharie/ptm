import { Inbox as InboxIcon } from "lucide-react";
import { Inbox } from "@/features/notifications/inbox";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { INBOX_PAGE_SIZE } from "@/lib/inbox";
import { requireUser } from "@/server/auth/session";
import { listNotificationsPage } from "@/server/notifications/notifications";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Inbox · PTM" };

export default async function InboxPage() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const initial = await listNotificationsPage(workspace, { limit: INBOX_PAGE_SIZE });

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <div className="mb-3 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <InboxIcon size={20} strokeWidth={1.75} className="text-fg-2" aria-hidden="true" />
        <h1 className="text-xl font-medium text-fg">Inbox</h1>
      </div>
      <Inbox workspaceUuid={workspace.uuid} initial={initial} />
    </div>
  );
}
