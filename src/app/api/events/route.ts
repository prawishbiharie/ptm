import { getCurrentUser } from "@/server/auth/session";
import { subscribeToWorkspace } from "@/server/realtime/hub";
import { getActiveWorkspace } from "@/server/workspaces/context";

/**
 * The live feed: a Server-Sent Events stream that says "something changed in your Workspace" (and
 * nothing else; no ids, no data). The page then asks for what it needs through the normal,
 * permission-checked pages, so this stream cannot show anyone anything they could not already open.
 *
 * It ends after a few minutes and the browser reconnects by itself, which re-checks that the person
 * is still signed in and still in the Workspace.
 */
const MAX_AGE_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 20_000;
/** Changes that arrive within this window are sent as one signal. */
const COALESCE_MS = 250;
const MAX_STREAMS_PER_USER = 8;

const open = new Map<number, number>();

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const workspace = await getActiveWorkspace(user);

  const count = open.get(user.id) ?? 0;
  if (count >= MAX_STREAMS_PER_USER) return new Response("Too many open tabs.", { status: 429 });
  open.set(user.id, count + 1);

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let pending: ReturnType<typeof setTimeout> | null = null;
      const send = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const signal = (event: "change" | "resync") => {
        if (pending) return;
        pending = setTimeout(() => {
          pending = null;
          send(`event: ${event}\ndata: {}\n\n`);
        }, COALESCE_MS);
      };

      const unsubscribe = subscribeToWorkspace(workspace.id, { onChange: () => signal("change"), onResync: () => signal("resync") });
      const heartbeat = setInterval(() => send(": keep-alive\n\n"), HEARTBEAT_MS);
      const ageLimit = setTimeout(() => cleanup(), MAX_AGE_MS + Math.random() * 30_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeat);
        clearTimeout(ageLimit);
        if (pending) clearTimeout(pending);
        open.set(user.id, Math.max(0, (open.get(user.id) ?? 1) - 1));
        try {
          controller.close();
        } catch {
          // Already closed by the browser.
        }
      };
      request.signal.addEventListener("abort", cleanup);
      // `ready` tells the page the stream is live (it refreshes once after a reconnect, to catch up).
      send(`retry: 3000\nevent: ready\ndata: {}\n\n`);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
