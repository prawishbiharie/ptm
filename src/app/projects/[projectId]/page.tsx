import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EmptyState } from "@/components/ui/empty-state";
import { ProjectHeader } from "@/features/projects/project-header";
import { TaskList } from "@/features/tasks/task-list";
import { VisitTracker } from "@/features/projects/visit-tracker";
import { AppShell } from "@/features/shell/app-shell";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser, listWorkspaceMembers } from "@/server/projects/queries";
import { listProjectStatuses, listProjectTasks } from "@/server/tasks/queries";

async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const parsed = z.uuid().safeParse(projectId);
  if (!parsed.success) notFound();

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data);
  if (!found) notFound();

  const [members, statuses, tasks] = await Promise.all([
    listWorkspaceMembers(found.workspace),
    listProjectStatuses(found.workspace, found.project.id),
    listProjectTasks(found.workspace, found.project),
  ]);

  // "Today" is the UTC date for now; a per-user time zone comes with user settings.
  const today = new Date().toISOString().slice(0, 10);
  const closed = new Set(statuses.filter((s) => s.category === "done" || s.category === "canceled").map((s) => s.uuid));
  const overdueCount = tasks.filter((t) => t.dueDate && t.dueDate < today && !closed.has(t.statusUuid)).length;

  return (
    <AppShell user={user} workspace={found.workspace} projectUuid={found.project.uuid}>
      <ProjectHeader
        project={found.project}
        isFavorite={found.isFavorite}
        members={members.map((m) => ({ id: m.uuid, name: m.name }))}
        overdueCount={overdueCount}
      />
      {tasks.length === 0 ? (
        <EmptyState title="No tasks yet" description="Tasks you add to this project will show up here." />
      ) : (
        <TaskList projectUuid={found.project.uuid} statuses={statuses} tasks={tasks} serverToday={today} />
      )}
      <VisitTracker uuid={found.project.uuid} />
    </AppShell>
  );
}

export default function Page(props: { params: Promise<{ projectId: string }> }) {
  return (
    <Suspense>
      <ProjectPage params={props.params} />
    </Suspense>
  );
}
