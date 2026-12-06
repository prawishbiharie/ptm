import { Flag } from "lucide-react";
import { cn } from "@/lib/cn";
import { priorityLabel, type Priority } from "@/lib/task-fields";

const colorClass: Record<Priority, string> = {
  urgent: "text-danger",
  high: "text-warning",
  medium: "text-fg-2",
  low: "text-fg-3",
  none: "text-fg-3",
};

/**
 * Priority flag. Urgent is a red filled flag, High an amber filled flag, Medium a neutral outline.
 * In list rows (`variant="row"`, the default) Low and None render nothing; menus and the task panel
 * pass `variant="full"` to always draw the flag next to the priority name.
 * Every flag has an accessible name and a tooltip, so priority is never color alone.
 */
export function PriorityFlag({
  priority,
  variant = "row",
  size = 14,
  className,
}: {
  priority: Priority;
  variant?: "row" | "full";
  size?: number;
  className?: string;
}) {
  if (variant === "row" && (priority === "none" || priority === "low")) return null;

  const filled = priority === "urgent" || priority === "high";
  const name = priority === "none" ? priorityLabel.none : `${priorityLabel[priority]} priority`;

  return (
    <span role="img" aria-label={name} title={name} className={cn("inline-flex flex-none", colorClass[priority], className)}>
      <Flag size={size} strokeWidth={1.75} fill={filled ? "currentColor" : "none"} aria-hidden="true" />
    </span>
  );
}
