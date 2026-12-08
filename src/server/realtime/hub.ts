import "server-only";
import { Client } from "pg";

/**
 * Listens to the database's change signals (see migration 0010) and hands them to whoever is
 * subscribed to that Workspace. One database connection per server process serves every browser
 * connection; with several server processes each has its own, since Postgres tells all listeners.
 *
 * Nothing but "something changed in Workspace N" ever passes through here. If the connection drops,
 * signals may be lost, so after it comes back every subscriber is told to refresh once (`onResync`).
 */
type Subscriber = { onChange: () => void; onResync: () => void };

type Hub = {
  subscribers: Map<number, Set<Subscriber>>;
  client: Client | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  attempts: number;
};

const globalForHub = globalThis as unknown as { ptmRealtimeHub?: Hub };
const hub: Hub = (globalForHub.ptmRealtimeHub ??= { subscribers: new Map(), client: null, reconnectTimer: null, attempts: 0 });

function scheduleReconnect() {
  if (hub.reconnectTimer || hub.subscribers.size === 0) return;
  // 1 s, 2 s, 4 s ... up to 30 s.
  const delay = Math.min(30_000, 1000 * 2 ** hub.attempts++);
  hub.reconnectTimer = setTimeout(() => {
    hub.reconnectTimer = null;
    void connect();
  }, delay);
}

async function connect() {
  if (hub.client || hub.subscribers.size === 0) return;
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  hub.client = client;
  const lost = () => {
    if (hub.client !== client) return;
    hub.client = null;
    client.removeAllListeners();
    client.end().catch(() => {});
    scheduleReconnect();
  };
  client.on("error", lost);
  client.on("end", lost);
  client.on("notification", (message) => {
    const workspaceId = Number(message.payload);
    if (!Number.isInteger(workspaceId)) return;
    for (const subscriber of hub.subscribers.get(workspaceId) ?? []) subscriber.onChange();
  });
  try {
    await client.connect();
    await client.query("LISTEN ptm_changes");
    const reconnected = hub.attempts > 0;
    hub.attempts = 0;
    if (reconnected) for (const set of hub.subscribers.values()) for (const subscriber of set) subscriber.onResync();
  } catch (error) {
    console.error("[realtime] could not listen for changes:", (error as Error).message);
    lost();
  }
}

/** Starts hearing about changes in one Workspace. Returns the function that stops it. */
export function subscribeToWorkspace(workspaceId: number, subscriber: Subscriber): () => void {
  let set = hub.subscribers.get(workspaceId);
  if (!set) hub.subscribers.set(workspaceId, (set = new Set()));
  set.add(subscriber);
  void connect();
  return () => {
    set.delete(subscriber);
    if (set.size === 0) hub.subscribers.delete(workspaceId);
    // Nobody left: give the connection back.
    if (hub.subscribers.size === 0 && hub.client) {
      const client = hub.client;
      hub.client = null;
      client.removeAllListeners();
      client.end().catch(() => {});
    }
  };
}
