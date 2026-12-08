import { sql } from "drizzle-orm";
import { boolean, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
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
    ...timestamps,
  },
  (t) => [
    // One account per email, compared case-insensitively.
    uniqueIndex("users_email_lower_unique").on(sql`lower(${t.email})`),
  ],
);
