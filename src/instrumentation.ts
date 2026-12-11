import type { Instrumentation } from "next";

/** Starts the background check for reminders that have come due (only in the running server, never while building). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startReminderScheduler } = await import("@/server/reminders/scheduler");
    startReminderScheduler();
  }
}

/** The same error is sent to the webhook at most once in this long, and at most this many messages an hour. */
const REPEAT_AFTER_MS = 10 * 60 * 1000;
const MAX_PER_HOUR = 20;
const recent = new Map<string, number>();
let sentThisHour = { count: 0, resetAt: 0 };

/**
 * Tells the operator about an unhandled error, if `ERROR_WEBHOOK_URL` is set in the host's environment: a Slack,
 * Discord or Mattermost incoming-webhook address (or anything that accepts a JSON post with `text`). The message has
 * the error, the route and the reference shown to the person, never request bodies, cookies or headers.
 * Repeats of one error are held back and the total is capped, so a broken page cannot flood the channel.
 */
async function notifyOperator(summary: { message: string; route?: string; method: string; digest?: string }) {
  const url = process.env.ERROR_WEBHOOK_URL?.trim();
  if (!url) return;
  const now = Date.now();
  const key = `${summary.route ?? ""}:${summary.message}`;
  if ((recent.get(key) ?? 0) + REPEAT_AFTER_MS > now) return;
  if (recent.size > 200) recent.clear();
  recent.set(key, now);
  if (sentThisHour.resetAt <= now) sentThisHour = { count: 0, resetAt: now + 60 * 60 * 1000 };
  if (++sentThisHour.count > MAX_PER_HOUR) return;

  const text = `PTM error: ${summary.message.slice(0, 300)}\n${summary.method} ${summary.route ?? "?"}${summary.digest ? ` (reference ${summary.digest})` : ""}`;
  try {
    // `text` is what Slack and Mattermost read, `content` what Discord reads.
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // The webhook being down must never make things worse; the error is in the log anyway.
  }
}

/**
 * Writes every unhandled server error as one JSON line to the container's log, so the host's log view
 * (or a log collector) can search and alert on it. Only the error and where it happened are logged:
 * never request bodies, cookies or headers.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const err = error as Error & { digest?: string };
  console.error(
    JSON.stringify({
      level: "error",
      event: "request_error",
      message: err.message,
      digest: err.digest,
      stack: err.stack,
      method: request.method,
      path: request.path.split("?")[0],
      route: context.routePath,
      routeType: context.routeType,
    }),
  );
  await notifyOperator({ message: err.message, route: context.routePath, method: request.method, digest: err.digest });
};
