"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { markRead } from "@/server/notifications/notifications";
import { listUserWorkspaces } from "@/server/workspaces/context";

/**
 * Marks one notification of the signed-in member read; with no id, marks all of them in that
 * Workspace. The Workspace is the one the sidebar is showing (a project page can belong to a
 * Workspace other than the remembered one), and the member must belong to it.
 */
export async function markNotificationsReadAction(workspaceUuid: string, notificationUuid?: string): Promise<void> {
  const parsed = z.object({ workspace: z.uuid(), notification: z.uuid().optional() }).safeParse({ workspace: workspaceUuid, notification: notificationUuid });
  if (!parsed.success) return;
  const user = await requireUser();
  const workspace = (await listUserWorkspaces(user.id)).find((w) => w.uuid === parsed.data.workspace);
  if (!workspace) return;
  await markRead(workspace, parsed.data.notification);
  // The unread count sits in the sidebar of every page.
  revalidatePath("/", "layout");
}
