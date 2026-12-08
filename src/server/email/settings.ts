import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { workspaceEmailSettings, workspaces } from "@/server/db/schema";
import { canEditWorkspace } from "@/lib/roles";
import type { EmailSettingsInput, EmailSettingsResult, EmailSettingsView, SmtpSecurityValue } from "@/lib/email-settings";
import { recordWorkspaceActivity } from "@/server/activity/log";
import { rateLimit } from "@/server/auth/rate-limit";
import type { WorkspaceContext } from "@/server/workspaces/context";
import { sendWorkspaceEmail } from "./mailer";
import { seal } from "./secret-box";
import { testEmail } from "./templates";

const NOT_ALLOWED = { ok: false, error: "Only an Owner or Admin can change the email settings." } as const;

const hostPattern = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/;
const noLineBreaks = (value: string) => !/[\r\n]/.test(value);

const inputSchema = z.object({
  host: z.string().trim().min(1, "Enter the SMTP host.").max(253).regex(hostPattern, "Enter a host name such as smtp.example.com."),
  port: z.number().int("Enter a port number.").min(1, "Enter a port from 1 to 65535.").max(65535, "Enter a port from 1 to 65535."),
  security: z.enum(["none", "starttls", "tls"]),
  username: z.string().trim().max(254).refine(noLineBreaks, "That username is not valid."),
  password: z.string().max(512),
  fromEmail: z.string().trim().toLowerCase().pipe(z.email("Enter the address the email comes from.").max(254)),
  fromName: z.string().trim().max(80, "Use 80 characters or fewer.").refine(noLineBreaks, "That name is not valid."),
  enabled: z.boolean(),
});

/** The saved settings for the settings page, or null when none are saved. Owner and Admin only. */
export async function getEmailSettings(ws: WorkspaceContext): Promise<EmailSettingsView | null> {
  if (!canEditWorkspace(ws.role)) return null;
  const [row] = await db.select().from(workspaceEmailSettings).where(eq(workspaceEmailSettings.workspaceId, ws.id));
  if (!row) return null;
  return {
    host: row.host,
    port: row.port,
    security: row.security as SmtpSecurityValue,
    username: row.username ?? "",
    hasPassword: row.passwordEncrypted !== null,
    fromEmail: row.fromEmail,
    fromName: row.fromName ?? "",
    enabled: row.enabled,
  };
}

/** Saves the SMTP settings. A blank password keeps the saved one; no username means no login, so no password either. */
export async function saveEmailSettings(ws: WorkspaceContext, raw: EmailSettingsInput): Promise<EmailSettingsResult> {
  if (!canEditWorkspace(ws.role)) return NOT_ALLOWED;
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the settings and try again." };
  const input = parsed.data;

  return db.transaction(async (tx) => {
    // Lock the Workspace row so two Admins saving at once cannot both insert.
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, ws.id)).for("update");
    const [current] = await tx.select().from(workspaceEmailSettings).where(eq(workspaceEmailSettings.workspaceId, ws.id));

    let passwordEncrypted: string | null = null;
    if (input.username) {
      passwordEncrypted = input.password ? seal(input.password) : (current?.passwordEncrypted ?? null);
    }
    const values = {
      host: input.host,
      port: input.port,
      security: input.security,
      username: input.username || null,
      passwordEncrypted,
      fromEmail: input.fromEmail,
      fromName: input.fromName || null,
      enabled: input.enabled,
      updatedAt: new Date(),
    };
    if (current) await tx.update(workspaceEmailSettings).set(values).where(eq(workspaceEmailSettings.id, current.id));
    else await tx.insert(workspaceEmailSettings).values({ workspaceId: ws.id, ...values });

    await recordWorkspaceActivity(tx, ws, "workspace.email_settings_changed", { host: input.host, enabled: input.enabled });
    return { ok: true } as const;
  });
}

/** Sends a test message to the member's own address, so the settings can be tried without inviting anyone. */
export async function sendTestEmail(ws: WorkspaceContext, toEmail: string): Promise<EmailSettingsResult> {
  if (!canEditWorkspace(ws.role)) return NOT_ALLOWED;
  if (!rateLimit(`email-test:${ws.id}`, { max: 5, windowMs: 10 * 60 * 1000 })) {
    return { ok: false, error: "Too many test emails. Try again in a few minutes." };
  }
  const [workspace] = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, ws.id));
  return sendWorkspaceEmail(ws.id, toEmail, testEmail({ workspaceName: workspace?.name ?? "your Workspace" }));
}
