/**
 * Where to go after signing in or up: only an invitation page of this site, never a full URL, so a
 * crafted link cannot send people somewhere else. Anything else means "the start page".
 */
export function safeNext(value: unknown): string {
  return typeof value === "string" && /^\/invite\/[A-Za-z0-9_-]{20,100}$/.test(value) ? value : "/";
}
