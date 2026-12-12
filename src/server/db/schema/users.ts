import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";

export const users = pgTable(
  "users",
  {
    ...idColumn,
    ...publicId(),
    email: text().notNull(),
    emailVerified: boolean().notNull().default(false),
    name: text().notNull(),
    avatarUrl: text(),
    /** Whether the person is emailed about @mentions and assignments (needs email set up in the Workspace). */
    emailNotifications: boolean().notNull().default(true),
    /** Per kind, on top of `emailNotifications` (the master switch): emails for @mentions, assignments and own reminders. */
    emailMentions: boolean().notNull().default(true),
    emailAssignments: boolean().notNull().default(true),
    emailReminders: boolean().notNull().default(true),
    /** Whether an @mention or an assignment puts a notice in the person's inbox at all (reminders always do). */
    inAppMentions: boolean().notNull().default(true),
    inAppAssignments: boolean().notNull().default(true),
    /** When the person closed the welcome checklist (null: not yet). Accounts that existed before it was built start out closed. */
    /** Whether sign-in asks for a code from an authenticator app (two-factor authentication; the secret lives in `two_factors`). Kept in step by Better Auth. */
    twoFactorEnabled: boolean().notNull().default(false),
    onboardingDismissedAt: timestamp({ withTimezone: true }),
    /** IANA time zone the person's browser last reported ("Europe/Amsterdam"); null until it has. For dates computed without a browser (emails, reminders). */
    timeZone: text(),
    ...timestamps,
  },
  (t) => [
    // One account per email, compared case-insensitively.
    uniqueIndex("users_email_lower_unique").on(sql`lower(${t.email})`),
    check("users_name_length", sql`char_length(btrim(${t.name})) between 1 and 80`),
    check("users_email_shape", sql`char_length(${t.email}) between 3 and 254 and ${t.email} = lower(${t.email}) and position('@' in ${t.email}) > 1`),
    check("users_avatar_url_length", sql`${t.avatarUrl} is null or char_length(${t.avatarUrl}) <= 2048`),
    check("users_time_zone_shape", sql`${t.timeZone} is null or ${t.timeZone} ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'`),
  ],
);
