import "server-only";
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db } from "@/server/db";
import { workspaceEmailSettings } from "@/server/db/schema";
import { resolveSmtpHost } from "./network-guard";
import { open } from "./secret-box";
import { platformMail } from "./platform";
import type { EmailContent } from "./templates";

/** `notConfigured` is true when the Workspace has no email settings or has switched email off (not a failure to report loudly). */
export type SendResult = { ok: true } | { ok: false; error: string; notConfigured?: true };

/** How the connection to the SMTP server is secured. */
export const smtpSecurities = ["none", "starttls", "tls"] as const;
export type SmtpSecurity = (typeof smtpSecurities)[number];

const TIMEOUT_MS = 10_000;

/** A short sentence an Admin can act on, from whatever the SMTP library threw. Never includes the password. */
function explain(error: unknown, host: string, port: number): string {
  const code = (error as { code?: string })?.code;
  const response = (error as { responseCode?: number })?.responseCode;
  if (code === "EAUTH" || response === 535 || response === 534) return "The server rejected the username or password.";
  if (code === "ECONNREFUSED") return `The server at ${host}:${port} refused the connection. Check the port and the security setting.`;
  if (code === "ETIMEDOUT" || code === "ESOCKET" || code === "ECONNECTION") return `Could not reach ${host}:${port}. Check the host, the port and the security setting.`;
  if (code === "ENOTFOUND") return `Could not find the server “${host}”.`;
  if (code === "EENVELOPE" || (response && response >= 550)) return "The server did not accept the sender or recipient address.";
  if (typeof code === "string" && code.startsWith("ERR_SSL")) return "The secure connection failed. Try another security setting or port.";
  return "The email could not be sent. Check the settings and try again.";
}

type Server = {
  /** The host name as typed: shown in errors and used to check the certificate. */
  host: string;
  /** The address to connect to (the checked one for a Workspace server). */
  connectTo: string;
  port: number;
  security: SmtpSecurity;
  username: string | null;
  password: string | undefined;
  fromEmail: string;
  fromName: string;
};

async function deliver(server: Server, to: string, content: EmailContent): Promise<SendResult> {
  try {
    const transport = nodemailer.createTransport({
      // Connect to the address given, and still verify the certificate against the host name.
      host: server.connectTo,
      port: server.port,
      secure: server.security === "tls",
      requireTLS: server.security === "starttls",
      ignoreTLS: server.security === "none",
      tls: { servername: server.host },
      auth: server.username ? { user: server.username, pass: server.password ?? "" } : undefined,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: 2 * TIMEOUT_MS,
      name: "ptm",
    });
    await transport.sendMail({
      from: { name: server.fromName, address: server.fromEmail },
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
    return { ok: true };
  } catch (error) {
    console.error("[email] send failed:", (error as { code?: string })?.code ?? "unknown", (error as Error)?.message);
    return { ok: false, error: explain(error, server.host, server.port) };
  }
}

/**
 * Sends one email through the Workspace's own SMTP server. Fails with a readable message when the
 * Workspace has no settings, has switched email off, or the server refuses; callers decide whether
 * that matters (an invitation still works by link, so it only mentions it).
 * Only for email about that Workspace (invitations, @mentions, assignments): never account email.
 */
export async function sendWorkspaceEmail(workspaceId: number, to: string, content: EmailContent): Promise<SendResult> {
  const [settings] = await db.select().from(workspaceEmailSettings).where(eq(workspaceEmailSettings.workspaceId, workspaceId));
  if (!settings || !settings.enabled) return { ok: false, error: "Email is not set up for this Workspace.", notConfigured: true };

  let password: string | undefined;
  if (settings.passwordEncrypted) {
    const opened = open(settings.passwordEncrypted);
    if (opened === null) return { ok: false, error: "The saved SMTP password can no longer be read. Enter it again in the email settings." };
    password = opened;
  }

  const target = await resolveSmtpHost(settings.host);
  if (!target.ok) return target;

  return deliver(
    {
      host: settings.host,
      connectTo: target.address,
      port: settings.port,
      security: settings.security as SmtpSecurity,
      username: settings.username,
      password,
      fromEmail: settings.fromEmail,
      fromName: settings.fromName ?? "",
    },
    to,
    content,
  );
}

/**
 * Sends an account email (password reset, verification, address change) through the installation's
 * own SMTP server (see `platform.ts`). Its host is set by whoever runs PTM, so it is not checked
 * against private networks: an internal mail relay is fine there.
 */
export async function sendAccountEmail(to: string, content: EmailContent): Promise<SendResult> {
  const server = platformMail();
  if (!server) return { ok: false, error: "Email is not set up on this server.", notConfigured: true };
  return deliver({ ...server, connectTo: server.host, password: server.password ?? undefined }, to, content);
}
