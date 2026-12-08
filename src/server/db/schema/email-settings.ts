import { boolean, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { idColumn } from "../columns";
import { workspaceIdColumn } from "./workspaces";

/**
 * The SMTP server a Workspace sends its email through (invitations, password resets). One row per
 * Workspace. The password is stored encrypted (see src/server/email/secret-box.ts) and never leaves the
 * server: the settings page only learns whether one is saved. `security` is `none`, `starttls` or `tls`.
 * `enabled` switches sending off without losing the settings.
 */
export const workspaceEmailSettings = pgTable("workspace_email_settings", {
  ...idColumn,
  workspaceId: workspaceIdColumn().unique(),
  host: text().notNull(),
  port: integer().notNull(),
  security: text().notNull().default("starttls"),
  username: text(),
  passwordEncrypted: text(),
  fromEmail: text().notNull(),
  fromName: text(),
  enabled: boolean().notNull().default(true),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
