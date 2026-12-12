import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/server/auth/session";
import { rateLimit } from "@/server/auth/rate-limit";
import { importWorkspace, MAX_IMPORT_BYTES, previewImport } from "@/server/export/import";
import { getActiveWorkspace } from "@/server/workspaces/context";

/**
 * Reads an export file (the zip or its workspace.json) sent as the request body. Without `projects` it only looks and answers
 * with what is inside (`preview`); with `projects=<id>,<id>` it adds those projects to the active Workspace as new projects.
 * Owner and Admin only. Answers are JSON and never cached.
 */
export async function POST(request: Request) {
  // A page on another site must not be able to start an import in someone's browser.
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Not allowed." }, 403);

  const user = await getCurrentUser();
  if (!user) return json({ error: "Sign in first." }, 401);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_IMPORT_BYTES) return json({ error: "That file is too large (100 MB at most)." }, 413);

  const chosen = new URL(request.url).searchParams.get("projects");

  if (!rateLimit(`import:${user.id}:${chosen === null ? "look" : "do"}`, { max: chosen === null ? 30 : 10, windowMs: 60 * 60 * 1000 })) {
    return json({ error: "Too many imports. Try again in a while." }, 429);
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  const workspace = await getActiveWorkspace(user);

  if (chosen === null) {
    const result = await previewImport(workspace, bytes);
    return result.ok ? json({ preview: result.preview }) : json({ error: result.error }, 400);
  }

  const result = await importWorkspace(workspace, bytes, chosen.split(",").filter(Boolean));
  if (!result.ok) return json({ error: result.error }, 400);
  revalidatePath("/", "layout");
  return json({ projects: result.projects });
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
