import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";

export const users = pgTable(
  "users",
  {
    ...idColumn,
    ...publicId(),
    email: text().notNull(),
    emailVerifiedAt: timestamp({ withTimezone: true }),
    // Null once sign-in with Google or Microsoft exists (v2) and the user has no password.
    passwordHash: text(),
    name: text().notNull(),
    avatarUrl: text(),
    ...timestamps,
  },
  (t) => [
    // One account per email, compared case-insensitively.
    uniqueIndex("users_email_lower_unique").on(sql`lower(${t.email})`),
  ],
);
