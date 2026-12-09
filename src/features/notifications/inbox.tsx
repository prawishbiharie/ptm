"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Mail, MailOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { cn } from "@/lib/cn";
import type { NotificationItem, NotificationPage } from "@/server/notifications/notifications";
import { loadNotificationsAction, markNotificationUnreadAction, markNotificationsReadAction } from "./actions";
import { NotificationContent, notificationHref } from "./notification-content";
import { useUnreadCount } from "./unread";
import { safe } from "@/lib/safe-action";

type TabId = "all" | "unread";

const emptyText: Record<TabId, { title: string; description: string }> = {
  all: { title: "Nothing yet", description: "You will see it here when someone mentions you or assigns you a task." },
  unread: { title: "All caught up", description: "You have no unread notifications." },
};

/**
 * The inbox page: every notification of the member in this Workspace, newest first, 30 at a time, with
 * All and Unread tabs. Opening one goes to its task and marks it read; each row can also be flipped between
 * read and unread, and "Mark all as read" clears the rest. Read marks show at once and save in the background.
 */
export function Inbox({ workspaceUuid, initial }: { workspaceUuid: string; initial: NotificationPage }) {
  const unreadTotal = useUnreadCount();
  const [tab, setTab] = useState<TabId>("all");
  // Each tab keeps the pages loaded so far. The Unread tab is fetched fresh whenever it is opened.
  const [lists, setLists] = useState<Record<TabId, NotificationPage>>({ all: initial, unread: { items: [], nextCursor: null } });
  const [loadingTab, setLoadingTab] = useState<TabId | null>(null);
  const [pending, startTransition] = useTransition();

  const current = lists[tab];

  function setRead(uuid: string, read: boolean) {
    setLists((prev) => {
      const mark = (page: NotificationPage) => ({ ...page, items: page.items.map((i) => (i.uuid === uuid ? { ...i, read } : i)) });
      return { all: mark(prev.all), unread: mark(prev.unread) };
    });
  }

  function toggle(item: NotificationItem) {
    setRead(item.uuid, !item.read);
    startTransition(async () => {
      if (item.read) await safe(markNotificationUnreadAction)(workspaceUuid, item.uuid);
      else await safe(markNotificationsReadAction)(workspaceUuid, item.uuid);
    });
  }

  function markAll() {
    setLists((prev) => {
      const mark = (page: NotificationPage) => ({ ...page, items: page.items.map((i) => ({ ...i, read: true })) });
      return { all: mark(prev.all), unread: mark(prev.unread) };
    });
    startTransition(async () => {
      await safe(markNotificationsReadAction)(workspaceUuid);
    });
  }

  function openTab(next: TabId) {
    setTab(next);
    if (next !== "unread") return;
    setLoadingTab("unread");
    startTransition(async () => {
      const page = await safe(loadNotificationsAction)(workspaceUuid, { unreadOnly: true });
      setLoadingTab(null);
      if ("items" in page) setLists((prev) => ({ ...prev, unread: page }));
    });
  }

  function showMore() {
    const after = current.nextCursor;
    if (!after) return;
    const which = tab;
    startTransition(async () => {
      const page = await safe(loadNotificationsAction)(workspaceUuid, { unreadOnly: which === "unread", after });
      if (!("items" in page)) return;
      setLists((prev) => ({ ...prev, [which]: { items: [...prev[which].items, ...page.items], nextCursor: page.nextCursor } }));
    });
  }

  const loading = loadingTab === tab;

  return (
    <div className="max-w-2xl">
      <div className="flex items-center border-b border-line">
        <Tabs value={tab} onValueChange={(value) => openTab(value as TabId)}>
          <TabsList>
            <TabsTab value="all">All</TabsTab>
            <TabsTab value="unread">
              Unread
              {unreadTotal > 0 && <span className="rounded-full bg-accent-tint px-1.5 text-xs text-accent-text">{unreadTotal}</span>}
            </TabsTab>
          </TabsList>
        </Tabs>
        {unreadTotal > 0 && (
          <Button variant="ghost" onClick={markAll} className="ml-auto">
            Mark all as read
          </Button>
        )}
      </div>

      {loading ? (
        <p role="status" className="px-1 py-8 text-center text-[13px] text-fg-3">
          Loading…
        </p>
      ) : current.items.length === 0 ? (
        <EmptyState title={emptyText[tab].title} description={emptyText[tab].description} />
      ) : (
        <ul className="py-1">
          {current.items.map((item) => (
            <li key={item.uuid} className="group flex items-start rounded-control hover:bg-hover">
              <Link
                href={notificationHref(item)}
                onClick={() => {
                  if (!item.read) {
                    setRead(item.uuid, true);
                    startTransition(async () => {
                      await safe(markNotificationsReadAction)(workspaceUuid, item.uuid);
                    });
                  }
                }}
                className="flex min-w-0 flex-1 gap-2.5 rounded-control px-3 py-2.5 outline-none focus-visible:bg-hover"
              >
                <NotificationContent item={item} />
              </Link>
              <button
                type="button"
                onClick={() => toggle(item)}
                aria-label={item.read ? "Mark as unread" : "Mark as read"}
                title={item.read ? "Mark as unread" : "Mark as read"}
                className={cn(
                  "mr-1 mt-1.5 inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 outline-none transition-colors hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-accent max-md:size-11",
                  "md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100",
                )}
              >
                {item.read ? <Mail size={16} strokeWidth={1.75} aria-hidden="true" /> : <MailOpen size={16} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {!loading && current.nextCursor && (
        <div className="flex justify-center py-3">
          <Button onClick={showMore} disabled={pending}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}
