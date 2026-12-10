import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId } from "../columns";
import { workspaceRoleEnum } from "./enums";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * An invitation to join a Workspace by email. The link carries a random token; only its hash is
 * stored, so a leaked table cannot be used to join. Pending means not accepted, not revoked and
 * not expired; a Workspace has at most one pending invitation per email (a new one replaces it).
 */
export const invitations = pgTable(
  "invitations",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    /** Stored lower-case. */
    email: text().notNull(),
    role: workspaceRoleEnum().notNull(),
    invitedByMemberId: bigint({ mode: "number" }).notNull(),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    acceptedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "invitations_invited_by_fk",
      columns: [t.invitedByMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    uniqueIndex("invitations_one_pending_per_email")
      .on(t.workspaceId, t.email)
      .where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null`),
    check("invitations_email_lower", sql`${t.email} = lower(${t.email})`),
    check("invitations_role_invitable", sql`${t.role} in ('admin', 'member')`),
    check("invitations_token_hash_shape", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("invitations_email_length", sql`char_length(${t.email}) between 3 and 254`),
    index("invitations_invited_by_idx").on(t.invitedByMemberId),
    // Sign-up looks for a pending invitation by address alone.
    index("invitations_email_idx").on(t.email),
    index("invitations_workspace_idx").on(t.workspaceId, t.createdAt),
  ],
);
