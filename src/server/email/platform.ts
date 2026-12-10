import "server-only";
import type { SmtpSecurity } from "./mailer";

/**
 * The installation's own SMTP server, set by whoever runs PTM in the host environment (`SMTP_HOST`,
 * `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_FROM_NAME`).
 *
 * Account emails (password reset, email verification, address changes) only ever go through this
 * server. A Workspace's own SMTP server is chosen by that Workspace's Owner or Admins, so a reset link
 * sent through it could be read by them and used to take over the account.
 */
export type PlatformMail = {
  host: string;
  port: number;
  security: SmtpSecurity;
  username: string | null;
  password: string | null;
  fromEmail: string;
  fromName: string;
};

const defaultPort: Record<SmtpSecurity, number> = { starttls: 587, tls: 465, none: 25 };

/** The installation's SMTP server, or null when `SMTP_HOST` or `SMTP_FROM` is not set. */
export function platformMail(): PlatformMail | null {
  const host = process.env.SMTP_HOST?.trim();
  const fromEmail = process.env.SMTP_FROM?.trim();
  if (!host || !fromEmail) return null;
  const rawSecurity = (process.env.SMTP_SECURITY ?? "starttls").trim().toLowerCase();
  const security: SmtpSecurity = rawSecurity === "tls" || rawSecurity === "none" ? rawSecurity : "starttls";
  const port = Number(process.env.SMTP_PORT);
  return {
    host,
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : defaultPort[security],
    security,
    username: process.env.SMTP_USER?.trim() || null,
    password: process.env.SMTP_PASSWORD || null,
    fromEmail,
    fromName: process.env.SMTP_FROM_NAME?.trim() || "PTM",
  };
}

/**
 * New accounts must confirm their address before they can sign in, whenever the installation can
 * send the link. Without that, anyone could register someone else's address.
 */
export function emailVerificationRequired(): boolean {
  return platformMail() !== null;
}

/** Shown where an account email cannot be sent because the installation has no SMTP server. */
export const NO_PLATFORM_MAIL = "Email is not set up on this PTM server yet, so no link can be sent. Contact the people who run it.";
