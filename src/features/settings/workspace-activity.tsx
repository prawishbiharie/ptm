"use client";

import { useState } from "react";
import { describeWorkspaceActivity } from "@/lib/activity";
import { timeAgo } from "@/lib/time-ago";
import type { WorkspaceActivityRow } from "@/server/activity/log";

/** How many entries show before "Show more". */
const FIRST = 10;

/** The Workspace's own history for Owners and Admins: who did what to its people and settings, newest first. */
export function WorkspaceActivity({ activity }: { activity: WorkspaceActivityRow[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? activity : activity.slice(0, FIRST);

  return (
    <section aria-labelledby="workspace-activity" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="workspace-activity" className="m-0 text-[13px] font-medium text-fg">
        Activity
      </h2>
      {activity.length === 0 ? (
        <p className="mt-3 text-[13px] text-fg-3">Changes to people and settings will show up here.</p>
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {shown.map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="text-[13px] leading-snug text-fg-2">
              <span className="font-medium text-fg">{entry.actor.name}</span> {describeWorkspaceActivity(entry.action, entry.changes)}
              <time dateTime={entry.at} suppressHydrationWarning className="text-fg-3">
                {" · "}
                {timeAgo(entry.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
      {!all && activity.length > FIRST && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 text-xs text-fg-3 hover:text-fg hover:underline">
          Show {activity.length - FIRST} more
        </button>
      )}
    </section>
  );
}
