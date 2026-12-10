"use client";

import type { DueCount } from "@/server/tasks/my-tasks";
import { useToday } from "./use-today";

/**
 * The number beside My Tasks in the sidebar: open tasks assigned to you that are due today or are
 * overdue (what the Today and Overdue tabs add up to). "Today" is the browser's date. Shows
 * nothing when there are none, so an all-clear sidebar stays quiet.
 */
export function MyTasksCount({ dueCounts, serverToday }: { dueCounts: DueCount[]; serverToday: string }) {
  const today = useToday(serverToday);
  const total = dueCounts.reduce((sum, d) => (d.date <= today ? sum + d.count : sum), 0);
  if (total === 0) return null;
  return (
    <span className="text-xs text-fg-3" title={`${total} due today or overdue`}>
      {total}
      <span className="sr-only"> due or overdue</span>
    </span>
  );
}
