import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";

/**
 * Who is acting, for the database's row-level security: the signed-in user and the Workspace they work in.
 * The database sees these as the settings `app.user_id` and `app.workspace_id` (see migration 0018) and
 * only lets a query touch rows of that Workspace. With no scope at all, a query sees nothing.
 */
export type DbScope = { userId: number | null; workspaceId: number | null };

const NO_SCOPE: DbScope = { userId: null, workspaceId: null };

// Work that runs outside a request (the email sender after a response, scripts) names its scope explicitly.
const explicit = new AsyncLocalStorage<DbScope>();

// The scope of the current request, kept per request-headers object (one per request, in pages, server actions and
// route handlers alike). React's `cache` is not used: it does not persist inside server actions.
const perRequest = new WeakMap<object, DbScope>();

async function requestScope(): Promise<DbScope | null> {
  try {
    const key = await headers();
    let scope = perRequest.get(key);
    if (!scope) perRequest.set(key, (scope = { userId: null, workspaceId: null }));
    return scope;
  } catch {
    // Outside a request (a script, a background job) there are no headers.
    return null;
  }
}

export async function currentScope(): Promise<DbScope> {
  return explicit.getStore() ?? (await requestScope()) ?? NO_SCOPE;
}

/** Records the signed-in user for the rest of this request. */
export async function setRequestUser(userId: number) {
  const scope = await requestScope();
  if (scope) scope.userId = userId;
}

/** Records the Workspace this request works in. Call it only with a Workspace the user is a member of. */
export async function setRequestWorkspace(workspaceId: number) {
  const scope = await requestScope();
  if (scope) scope.workspaceId = workspaceId;
}

/** Runs `fn` with an explicit scope: for background work that has no request, such as emails sent after a response. */
export function runInScope<T>(scope: DbScope, fn: () => PromiseLike<T>): Promise<T> {
  // Awaited inside the scope: a Drizzle query is lazy and only runs when awaited, so returning it unawaited would run it outside.
  return explicit.run(scope, async () => await fn());
}
