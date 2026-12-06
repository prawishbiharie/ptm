import { pgEnum } from "drizzle-orm/pg-core";
import { workspaceRoles } from "@/lib/roles";
import { priorities, statusCategories } from "@/lib/task-fields";

// The value lists live in src/lib so the UI and the database share one source of truth.
export const workspaceRoleEnum = pgEnum("workspace_role", workspaceRoles);
export const statusCategoryEnum = pgEnum("status_category", statusCategories);
export const taskPriorityEnum = pgEnum("task_priority", priorities);
