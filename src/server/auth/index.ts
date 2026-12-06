import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/server/db";
import { accounts, sessions, users, verifications } from "@/server/db/schema";

/**
 * Authentication (Better Auth). Email and password only in v1; Google and Microsoft come in v2.
 *
 * The auth HTTP routes are deliberately not mounted: its responses carry the internal bigint
 * user id, which must never leave the server. The app calls `auth.api` from server actions only.
 * Mount a handler when OAuth callbacks are added, and strip ids from its responses.
 */
export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: users, session: sessions, account: accounts, verification: verifications },
  }),
  user: { fields: { image: "avatarUrl" } },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // Verification and password reset need an email sender, which is not set up yet.
    requireEmailVerification: false,
  },
  session: { expiresIn: 60 * 60 * 24 * 30 },
  advanced: { database: { generateId: "serial" } },
  plugins: [nextCookies()],
});
