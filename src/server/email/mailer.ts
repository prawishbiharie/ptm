import "server-only";
import nodemailer from "nodemailer";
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
  /** The address to connect to. */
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
 * Sends one email through the installation's SMTP server (see `platform.ts`): the only mail server PTM uses, for every
 * Workspace and every kind of email (account emails, invitations, @mention and assignment notices). Its host is set by
 * whoever runs PTM in the host environment, so it is not checked against private networks: an internal mail relay is fine.
 * Fails with `notConfigured` when the installation has no SMTP server; callers decide whether that matters (an invitation
 * still works by link, so it only mentions it).
 */
export async function sendEmail(to: string, content: EmailContent): Promise<SendResult> {
  const server = platformMail();
  if (!server) return { ok: false, error: "Email is not set up on this server.", notConfigured: true };
  return deliver({ ...server, connectTo: server.host, password: server.password ?? undefined }, to, content);
}
