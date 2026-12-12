import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { NewPhaseButton, PhasesManager } from "@/features/phases/phases-manager";
import { canEditProject } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listPhaseProgress } from "@/server/phases/phases";
import { findProjectForUser } from "@/server/projects/queries";
import { getToday } from "@/server/time/today";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";
import { Flag } from "lucide-react";

export const metadata = { title: "Phases · PTM" };

export default async function PhasesPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const parsed = z.uuid().safeParse(projectId);
  if (!parsed.success) notFound();

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data);
  if (!found) notFound();
  // The sidebar belongs to the Workspace being worked in: switch to this project's first, as the project page does.
  if (found.workspace.uuid !== (await getActiveWorkspace(user)).uuid) {
    redirect(`/workspace/switch?to=${found.workspace.uuid}&next=${encodeURIComponent(`/projects/${found.project.uuid}/phases`)}`);
  }

  const [phases, today] = await Promise.all([listPhaseProgress(found.workspace, found.project.id), getToday()]);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle
        icon={Flag}
        actions={
          <>
            <Link href={`/projects/${found.project.uuid}`} className="touch-target text-[13px] text-accent-text hover:underline">
              Back to project
            </Link>
            {canEditProject(found.workspace.role) && <NewPhaseButton projectUuid={found.project.uuid} />}
          </>
        }
      >
        {found.project.name} phases
      </PageTitle>
      <PhasesManager projectUuid={found.project.uuid} phases={phases} canEdit={canEditProject(found.workspace.role)} serverToday={today} />
    </div>
  );
}
