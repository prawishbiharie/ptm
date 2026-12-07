"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Bell } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/time-ago";
import type { NotificationItem } from "@/server/notifications/notifications";
import { markNotificationsReadAction } from "./actions";

/**
 * The bell in the sidebar header: a count of unread notifications and, when opened, the newest
 * ones. Opening one goes to its task and marks it read. Two kinds: "mentioned you in" and "assigned you".
 */
export function NotificationsBell({ workspaceUuid, items, unread }: { workspaceUuid: string; items: NotificationItem[]; unread: number }) {
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const markRead = (uuid?: string) => startTransition(() => markNotificationsReadAction(workspaceUuid, uuid));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        title="Notifications"
        className="relative inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg"
      >
        <Bell size={17} strokeWidth={1.75} aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-medium leading-none text-accent-fg"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0">
        <div className="flex h-10 items-center justify-between border-b border-line px-3">
          <h2 className="text-[13px] font-medium">Notifications</h2>
          {unread > 0 && (
            <button type="button" onClick={() => markRead()} className="rounded text-xs text-accent-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-accent">
              Mark all as read
            </button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-fg-3">Nothing yet. You will see it here when someone mentions you or assigns you a task.</p>
        ) : (
          <ul className="max-h-[min(24rem,70dvh)] overflow-y-auto py-1">
            {items.map((item) => (
              <li key={item.uuid}>
                <Link
                  href={`/projects/${item.projectUuid}?task=${item.taskUuid}`}
                  onClick={() => {
                    setOpen(false);
                    if (!item.read) markRead(item.uuid);
                  }}
                  className="flex gap-2.5 px-3 py-2 outline-none hover:bg-hover focus-visible:bg-hover"
                >
                  <Avatar name={item.actorName} id={item.actorUuid} size={24} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[13px] leading-snug", item.read ? "text-fg-2" : "text-fg")}>
                      <span className="font-medium">{item.actorName}</span> {item.type === "assignment" ? "assigned you" : "mentioned you in"}{" "}
                      <span className="text-fg-3">{item.taskKey}</span> {item.taskTitle}
                    </span>
                    {item.snippet && <span className="mt-0.5 block truncate text-xs text-fg-3">{item.snippet}</span>}
                    <span className="mt-0.5 block text-xs text-fg-3">{timeAgo(item.createdAt)}</span>
                  </span>
                  {!item.read && <span aria-label="Unread" className="mt-2 size-2 flex-none rounded-full bg-accent" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
