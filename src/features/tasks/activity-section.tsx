"use client";

import { useState } from "react";
import { describeActivity } from "@/lib/activity";
import { timeAgo } from "@/lib/time-ago";
import type { ActivityRow } from "@/server/activity/log";

/** How many entries show before "Show more". */
const FIRST = 6;

/**
 * The "Activity" block of the task panel: what changed on this task, newest first, one quiet line
 * each ("Maya changed status from To do to Done · 5 min ago").
 */
export function ActivitySection({ activity }: { activity: ActivityRow[] }) {
  const [all, setAll] = useState(false);
  if (activity.length === 0) return null;
  const shown = all ? activity : activity.slice(0, FIRST);

  return (
    <section aria-label="Activity" className="mt-8 border-t border-line pt-5">
      <h2 className="m-0 text-[13px] font-medium text-fg">Activity</h2>
      <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
        {shown.map((entry, index) => (
          <li key={`${entry.at}-${index}`} className="text-[13px] leading-snug text-fg-2">
            <span className="font-medium text-fg">{entry.actor.name}</span> {describeActivity(entry.action, entry.changes)}
            <time dateTime={entry.at} suppressHydrationWarning className="text-fg-3">
              {" · "}
              {timeAgo(entry.at)}
            </time>
          </li>
        ))}
      </ul>
      {!all && activity.length > FIRST && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 text-xs text-fg-3 hover:text-fg hover:underline">
          Show {activity.length - FIRST} more
        </button>
      )}
    </section>
  );
}
