"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { INBOX_PAGE_SIZE } from "@/lib/inbox";
import { requireUser } from "@/server/auth/session";
import { listNotificationsPage, markRead, markUnread, type NotificationPage } from "@/server/notifications/notifications";
import { listUserWorkspaces } from "@/server/workspaces/context";

/** The Workspace the page is showing, if the signed-in member belongs to it. */
async function memberWorkspace(workspaceUuid: string) {
  const parsed = z.uuid().safeParse(workspaceUuid);
  if (!parsed.success) return null;
  const user = await requireUser();
  return (await listUserWorkspaces(user.id)).find((w) => w.uuid === parsed.data) ?? null;
}

/**
 * Marks one notification of the signed-in member read; with no id, marks all of them in that
 * Workspace. The Workspace is the one the sidebar is showing (a project page can belong to a
 * Workspace other than the remembered one), and the member must belong to it.
 */
export async function markNotificationsReadAction(workspaceUuid: string, notificationUuid?: string): Promise<void> {
  const notification = z.uuid().optional().safeParse(notificationUuid);
  const workspace = await memberWorkspace(workspaceUuid);
  if (!notification.success || !workspace) return;
  await markRead(workspace, notification.data);
  // The unread count sits in the sidebar of every page.
  revalidatePath("/", "layout");
}

/** Marks one notification unread again (the inbox page offers it on each row). */
export async function markNotificationUnreadAction(workspaceUuid: string, notificationUuid: string): Promise<void> {
  const notification = z.uuid().safeParse(notificationUuid);
  const workspace = await memberWorkspace(workspaceUuid);
  if (!notification.success || !workspace) return;
  await markUnread(workspace, notification.data);
  revalidatePath("/", "layout");
}

/** One page of the inbox page's list: all notifications or only the unread ones, after the last item already shown. */
export async function loadNotificationsAction(
  workspaceUuid: string,
  options: { unreadOnly: boolean; after?: string },
): Promise<NotificationPage> {
  const parsed = z.object({ unreadOnly: z.boolean(), after: z.uuid().optional() }).safeParse(options);
  const workspace = await memberWorkspace(workspaceUuid);
  if (!parsed.success || !workspace) return { items: [], nextCursor: null };
  return listNotificationsPage(workspace, { limit: INBOX_PAGE_SIZE, ...parsed.data });
}
