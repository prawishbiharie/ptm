import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { getSidebarProjects } from "@/server/projects/queries";
import { getActiveWorkspace } from "@/server/workspaces/context";

// The start page has nothing of its own: it opens the first project of the active Workspace.
async function Start(): Promise<null> {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const { favorites, recent } = await getSidebarProjects(workspace);
  const first = favorites[0] ?? recent[0];
  redirect(first ? `/projects/${first.uuid}` : "/projects");
}

export default function Page() {
  return (
    <Suspense>
      <Start />
    </Suspense>
  );
}
