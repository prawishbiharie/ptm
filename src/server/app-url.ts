import "server-only";
import { headers } from "next/headers";

/**
 * The public address of the app, for links in emails: BETTER_AUTH_URL when set (the configured,
 * trusted one), else the host of the current request.
 */
export async function appUrl(): Promise<string> {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
