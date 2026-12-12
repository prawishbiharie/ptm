import { getCurrentUser } from "@/server/auth/session";
import { rateLimit } from "@/server/auth/rate-limit";
import { exportWorkspace, type ExportFormat } from "@/server/export/export";
import { getActiveWorkspace } from "@/server/workspaces/context";

/**
 * Downloads the active Workspace's data: `?format=zip` (everything, split into one folder per project, with the single JSON inside), `?format=json` (the one JSON file) or `?format=csv` (tasks as a spreadsheet).
 * Owner and Admin only. The answer is never cached.
 */
export async function GET(request: Request) {
  // A page on another site must not be able to start an export in someone's browser.
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response("Not allowed.", { status: 403 });

  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });

  const format = new URL(request.url).searchParams.get("format");
  if (format !== "zip" && format !== "json" && format !== "csv") return new Response("Use format=zip, format=json or format=csv.", { status: 400 });

  if (!rateLimit(`export:${user.id}`, { max: 10, windowMs: 60 * 60 * 1000 })) {
    return new Response("Too many exports. Try again in a while.", { status: 429 });
  }

  const workspace = await getActiveWorkspace(user);
  const result = await exportWorkspace(workspace, format as ExportFormat);
  if (!result.ok) return new Response(result.error, { status: 403 });

  return new Response(result.body as BodyInit, {
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
