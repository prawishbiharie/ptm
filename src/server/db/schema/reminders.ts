import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import { idColumn } from "../columns";
import { tasks } from "./tasks";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * One member's reminder about one task, private to them. `kind` says how `remind_at` was worked out: `at_due`
 * (the due date at `time_of_day`), `day_before` (the day before it) or `custom` (a moment they picked, `remind_at` as is).
 * The first two follow the task's due date when it changes; times are in the member's own time zone. When the reminder
 * is due the scheduler makes an inbox notification (and email) and sets `fired_at`; setting a reminder again, or the due
 * date moving, arms it afresh. One reminder per member and task.
 */
export const taskReminders = pgTable(
  "task_reminders",
  {
    ...idColumn,
    workspaceId: workspaceIdColumn(),
    memberId: bigint({ mode: "number" }).notNull(),
    taskId: bigint({ mode: "number" }).notNull(),
    kind: text().notNull(),
    /** "HH:MM", for the two relative kinds. */
    timeOfDay: text().notNull().default("09:00"),
    remindAt: timestamp({ withTimezone: true }).notNull(),
    firedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("task_reminders_member_task_unique").on(t.memberId, t.taskId),
    foreignKey({
      name: "task_reminders_member_fk",
      columns: [t.memberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    foreignKey({
      name: "task_reminders_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    check("task_reminders_kind_known", sql`${t.kind} in ('at_due', 'day_before', 'custom')`),
    check("task_reminders_time_of_day_format", sql`${t.timeOfDay} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    // What the scheduler looks up every minute: reminders not yet fired, soonest first.
    index("task_reminders_pending_idx").on(t.remindAt).where(sql`${t.firedAt} is null`),
    index("task_reminders_task_idx").on(t.taskId),
  ],
);
