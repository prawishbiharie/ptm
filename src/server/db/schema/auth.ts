import { bigint, boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, timestamps } from "../columns";
import { users } from "./users";

// Tables owned by the auth library (Better Auth). Shapes follow its schema; ids are our internal
// bigint ids and none of these tables is ever exposed to clients. Passwords live in `accounts.password`.

export const sessions = pgTable(
  "sessions",
  {
    ...idColumn,
    userId: bigint({ mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    ...timestamps,
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    ...idColumn,
    userId: bigint({ mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // "credential" for email and password; "google" or "microsoft" later.
    providerId: text().notNull(),
    accountId: text().notNull(),
    password: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    ...timestamps,
  },
  (t) => [
    index("accounts_user_idx").on(t.userId),
    // One external identity (a Google or Microsoft account) links to one user.
    uniqueIndex("accounts_provider_account_unique").on(t.providerId, t.accountId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    ...idColumn,
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);


/**
 * The authenticator-app secret and recovery codes of a person who turned on two-factor authentication (Better Auth's
 * two-factor plugin). Both are encrypted with BETTER_AUTH_SECRET, so that secret must never change. A row with
 * `verified = false` is a setup that was started but not confirmed with a first code: it does not protect the account yet.
 */
export const twoFactors = pgTable(
  "two_factors",
  {
    ...idColumn,
    userId: bigint({ mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    secret: text().notNull(),
    backupCodes: text().notNull(),
    verified: boolean().notNull().default(false),
    failedVerificationCount: integer().notNull().default(0),
    lockedUntil: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("two_factors_user_unique").on(t.userId)],
);

/**
 * Authenticator codes already used to sign in or to confirm a sensitive change. A 6-digit code is valid for about 90 seconds,
 * so without this a code that was watched or intercepted could be used again by someone else inside that time. One row per
 * (person, code); the daily purge job deletes old rows.
 */
export const twoFactorUsedCodes = pgTable(
  "two_factor_used_codes",
  {
    ...idColumn,
    userId: bigint({ mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    code: text().notNull(),
    usedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("two_factor_used_codes_unique").on(t.userId, t.code), index("two_factor_used_codes_used_at_idx").on(t.usedAt)],
);
