import { bigint, date, foreignKey, index, integer, pgTable, timestamp, unique } from "drizzle-orm/pg-core";
import { idColumn } from "../columns";
import { tasks } from "./tasks";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * "My Day": the tasks one member plans to work on, a private list that nobody else sees or can see anyone's. A task
 * has at most one row per member (`plan_date` is the day it is planned for; carrying it over moves the date), so the list
 * for a day is "rows with that date" and "unfinished from an earlier day" is "rows with an older date whose task is not
 * done". `position` orders the day's list. A row is only a pointer: a deleted or archived task stops showing. Old rows are
 * removed by the daily purge job.
 */
export const myDay = pgTable(
  "my_day",
  {
    ...idColumn,
    workspaceId: workspaceIdColumn(),
    memberId: bigint({ mode: "number" }).notNull(),
    taskId: bigint({ mode: "number" }).notNull(),
    /** The calendar day the task is planned for, in the member's own time zone ("YYYY-MM-DD"). */
    planDate: date({ mode: "string" }).notNull(),
    position: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("my_day_member_task_unique").on(t.memberId, t.taskId),
    foreignKey({
      name: "my_day_member_fk",
      columns: [t.memberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    foreignKey({
      name: "my_day_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    // A member's list for a day, and the foreign-key lookups when tasks are erased.
    index("my_day_member_date_idx").on(t.workspaceId, t.memberId, t.planDate),
    index("my_day_task_idx").on(t.taskId),
  ],
);
