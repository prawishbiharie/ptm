export const statusCategories = ["not_started", "active", "done", "canceled"] as const;
export type StatusCategory = (typeof statusCategories)[number];

export const priorities = ["none", "low", "medium", "high", "urgent"] as const;
export type Priority = (typeof priorities)[number];

export const priorityLabel: Record<Priority, string> = {
  none: "No priority",
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

/** How many people one task can be assigned to. */
export const MAX_ASSIGNEES = 20;

/**
 * How far along an Active status is among its project's Active statuses (in workflow order), as 0 to 1, so that
 * "In progress" and "In review" do not look the same. Undefined when it is not Active or the only Active one (then the
 * plain Active icon is used). Pass the project's statuses in workflow order.
 */
export function statusProgress(statuses: { uuid: string; category: StatusCategory }[], uuid: string): number | undefined {
  const active = statuses.filter((s) => s.category === "active");
  const index = active.findIndex((s) => s.uuid === uuid);
  if (index < 0 || active.length < 2) return undefined;
  return (index + 1) / (active.length + 1);
}
