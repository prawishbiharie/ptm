import "server-only";
import { runInScope } from "@/server/db/scope";
import { sendPendingNotificationEmails } from "@/server/notifications/email";
import { fireDueReminders } from "./reminders";

const EVERY_MS = 30_000;

/** The address for links in emails: no request exists here, so it is the configured one. */
const baseUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");

async function tick() {
  try {
    const workspaces = await fireDueReminders();
    for (const workspaceId of workspaces) {
      await runInScope({ userId: null, workspaceId }, () => sendPendingNotificationEmails(workspaceId, baseUrl())).catch((error) =>
        console.error(JSON.stringify({ level: "error", event: "reminder_email_failed", message: (error as Error).message })),
      );
    }
  } catch (error) {
    console.error(JSON.stringify({ level: "error", event: "reminder_tick_failed", message: (error as Error).message }));
  }
}

/**
 * Checks for reminders that have come due every 30 seconds, inside the server process (so a deployment needs no extra job).
 * Safe with several server processes: `fireDueReminders` claims rows so none is handled twice. Starts once per process.
 */
export function startReminderScheduler() {
  const state = globalThis as { __ptmReminderScheduler?: boolean };
  if (state.__ptmReminderScheduler) return;
  state.__ptmReminderScheduler = true;
  setTimeout(tick, 5_000).unref();
  setInterval(tick, EVERY_MS).unref();
}
