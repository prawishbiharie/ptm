import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { idColumn } from "../columns";
import { workspaceIdColumn } from "./workspaces";

/**
 * The SMTP server a Workspace sends its email through (invitations, password resets). One row per
 * Workspace. The password is stored encrypted (see src/server/email/secret-box.ts) and never leaves the
 * server: the settings page only learns whether one is saved. `security` is `none`, `starttls` or `tls`.
 * `enabled` switches sending off without losing the settings.
 */
export const workspaceEmailSettings = pgTable(
  "workspace_email_settings",
  {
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
},
  (t) => [
    check("workspace_email_settings_security_known", sql`${t.security} in ('none', 'starttls', 'tls')`),
    check("workspace_email_settings_port_range", sql`${t.port} between 1 and 65535`),
    check("workspace_email_settings_host_length", sql`char_length(${t.host}) between 1 and 253`),
    check("workspace_email_settings_from_email_length", sql`char_length(${t.fromEmail}) between 3 and 254`),
    check("workspace_email_settings_from_name_length", sql`${t.fromName} is null or char_length(${t.fromName}) <= 100`),
    check("workspace_email_settings_username_length", sql`${t.username} is null or char_length(${t.username}) <= 254`),
  ],
);
