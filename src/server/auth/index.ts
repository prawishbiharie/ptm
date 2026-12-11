import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { after } from "next/server";
import { db } from "@/server/db";
import { accounts, sessions, twoFactors, users, verifications } from "@/server/db/schema";
import { RESET_VALID_SECONDS, sendPasswordResetEmail } from "@/server/email/password-reset";
import { checkSignUp, signUpRefusal } from "./signup-policy";
import { sendChangeConfirmationLink, sendVerificationLink } from "@/server/email/verification";
import { emailVerificationRequired } from "@/server/email/platform";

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
    schema: { user: users, session: sessions, account: accounts, verification: verifications, twoFactor: twoFactors },
  }),
  user: {
    fields: { image: "avatarUrl" },
    changeEmail: {
      enabled: true,
      // A verified person confirms the change from their current address first; Better Auth then asks the new address to confirm too.
      sendChangeEmailConfirmation: async ({ user, newEmail, token }) => {
        after(() => sendChangeConfirmationLink({ id: Number(user.id), name: user.name, email: user.email }, newEmail, token));
      },
    },
  },
  emailVerification: {
    expiresIn: 60 * 60 * 24,
    // While verification is required, signing in to an unconfirmed account sends a fresh link,
    // and opening a link signs the person in (the confirm page still asks for a click first).
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    // Better Auth builds a link to its own (unmounted) routes; we send our own page's link with the token instead.
    sendVerificationEmail: async ({ user, token }) => {
      after(() => sendVerificationLink({ id: Number(user.id), name: user.name, email: user.email }, token));
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // Required whenever the installation can send the link (SMTP_* set): otherwise anyone could register someone else's address.
    // Without an installation SMTP server it cannot be required, or nobody could ever sign in.
    requireEmailVerification: emailVerificationRequired(),
    resetPasswordTokenExpiresIn: RESET_VALID_SECONDS,
    // A reset signs the account out everywhere, in case someone else had it.
    revokeSessionsOnPasswordReset: true,
    // Better Auth builds a link to its own (unmounted) routes; we send our own page's link with the token instead.
    // The send runs after the response, so how long it takes does not show whether the account exists.
    sendResetPassword: async ({ user, token }) => {
      after(() => sendPasswordResetEmail({ id: Number(user.id), name: user.name, email: user.email }, token));
    },
  },
  databaseHooks: {
    user: {
      create: {
        // The sign-up form checks this first for a friendlier answer; this is the backstop for any other way in.
        before: async (user) => {
          const decision = await checkSignUp(user.email.trim().toLowerCase());
          if (!decision.ok) throw new APIError("FORBIDDEN", { message: signUpRefusal(decision.reason) });
        },
      },
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 30 },
  advanced: { database: { generateId: "serial" } },
  plugins: [
    // Two-factor authentication with an authenticator app (TOTP) and one-time recovery codes. No emailed or texted codes
    // (otpOptions is left out) and no "trust this device": every sign-in with it turned on asks for a code.
    twoFactor({ issuer: "PTM", twoFactorCookieMaxAge: 600 }),
    nextCookies(),
  ],
});
