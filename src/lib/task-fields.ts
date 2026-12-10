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
