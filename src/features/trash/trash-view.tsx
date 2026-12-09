"use client";

import { useState, useTransition } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { timeAgo } from "@/lib/time-ago";
import type { TrashedProject, TrashedTask } from "@/server/trash/trash";
import { restoreProjectAction, restoreTaskAction } from "./actions";
import { safe } from "@/lib/safe-action";

function Meta({ deletedBy, deletedAt }: { deletedBy: string | null; deletedAt: string }) {
  return (
    <span>
      Deleted {timeAgo(deletedAt)}
      {deletedBy ? ` by ${deletedBy}` : ""}
    </span>
  );
}

/** One row with a Restore button; shows the error from the server under the row when a restore is refused. */
function Row({
  title,
  lead,
  details,
  restore,
}: {
  title: string;
  lead: string;
  details: React.ReactNode;
  restore: () => ReturnType<typeof restoreTaskAction>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <span className="w-16 flex-none truncate text-xs tabular-nums text-fg-3">{lead}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-fg">{title}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-fg-3">{details}</p>
        </div>
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await restore();
              if (!result.ok) setError(result.error);
            })
          }
        >
          <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
          Restore
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 pl-[76px] text-xs text-danger-text">
          {error}
        </p>
      )}
    </li>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-sm font-medium text-fg">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-fg-3">{hint}</p>}
      <ul className="mt-2">{children}</ul>
    </section>
  );
}

export function TrashView({
  tasks,
  projects,
  canEdit,
  canRestoreProjects,
}: {
  tasks: TrashedTask[];
  projects: TrashedProject[];
  canEdit: boolean;
  canRestoreProjects: boolean;
}) {
  if (!canEdit) {
    return <EmptyState icon={<Trash2 size={22} strokeWidth={1.5} aria-hidden="true" />} title="Nothing to show" description="Guests cannot see or restore deleted items." />;
  }
  if (tasks.length === 0 && projects.length === 0) {
    return (
      <EmptyState
        icon={<Trash2 size={22} strokeWidth={1.5} aria-hidden="true" />}
        title="The Trash is empty"
        description="Deleted tasks and projects wait here, so you can bring them back."
      />
    );
  }

  return (
    <div className="max-w-3xl">
      {tasks.length > 0 && (
        <Section title="Tasks" hint="A deleted task comes back with the subtasks that were deleted with it.">
          {tasks.map((t) => (
            <Row
              key={t.uuid}
              lead={t.key}
              title={t.title}
              restore={() => safe(restoreTaskAction)(t.uuid)}
              details={
                <>
                  <span>{t.project.name}</span>
                  {t.parentKey && <span>Subtask of {t.parentKey}</span>}
                  {t.subtaskCount > 0 && (
                    <span>
                      {t.subtaskCount} {t.subtaskCount === 1 ? "subtask" : "subtasks"}
                    </span>
                  )}
                  <Meta deletedBy={t.deletedBy} deletedAt={t.deletedAt} />
                </>
              }
            />
          ))}
        </Section>
      )}
      {canRestoreProjects && projects.length > 0 && (
        <Section title="Projects" hint="Its tasks are still inside, as they were.">
          {projects.map((p) => (
            <Row
              key={p.uuid}
              lead={p.key}
              title={p.name}
              restore={() => safe(restoreProjectAction)(p.uuid)}
              details={<Meta deletedBy={p.deletedBy} deletedAt={p.deletedAt} />}
            />
          ))}
        </Section>
      )}
    </div>
  );
}
