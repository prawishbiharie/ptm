import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/time-ago";
import type { NotificationItem } from "@/server/notifications/notifications";

/** What one notification says, shared by the bell and the inbox page: avatar, sentence, snippet, time, unread dot. Put it inside the row's link. */
export function NotificationContent({ item }: { item: NotificationItem }) {
  return (
    <>
      <Avatar name={item.actorName} id={item.actorUuid} size={24} className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[13px] leading-snug", item.read ? "text-fg-2" : "text-fg")}>
          {item.type === "reminder" ? (
            <span className="font-medium">Reminder:</span>
          ) : (
            <>
              <span className="font-medium">{item.actorName}</span> {item.type === "assignment" ? "assigned you" : "mentioned you in"}
            </>
          )}{" "}
          <span className="whitespace-nowrap text-fg-3">{item.taskKey}</span> {item.taskTitle}
        </span>
        {item.snippet && <span className="mt-0.5 block truncate text-xs text-fg-3">{item.snippet}</span>}
        <span className="mt-0.5 block text-xs text-fg-3">{timeAgo(item.createdAt)}</span>
      </span>
      {!item.read && <span aria-label="Unread" className="mt-2 size-2 flex-none rounded-full bg-accent" />}
    </>
  );
}

/** Where a notification leads: its task, in the project's saved view. */
export function notificationHref(item: NotificationItem) {
  return `/projects/${item.projectUuid}?task=${item.taskUuid}`;
}
