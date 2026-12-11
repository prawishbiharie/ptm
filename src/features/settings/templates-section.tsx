"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { deleteTemplateAction } from "@/features/projects/actions";
import { safe } from "@/lib/safe-action";
import type { TemplateSummary } from "@/server/projects/templates";

/** The Workspace's project templates, with delete for Owners and Admins. They are made from a project's settings page. */
export function TemplatesSection({ templates, canEdit }: { templates: TemplateSummary[]; canEdit: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function remove(uuid: string) {
    setError(null);
    startTransition(async () => {
      const result = await safe(deleteTemplateAction)(uuid);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="project-templates" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="project-templates" className="m-0 text-[13px] font-medium text-fg">
        Project templates
      </h2>
      <p className="mb-3 mt-1 text-[13px] text-fg-3">Pick one under “Start from” when you create a project. {canEdit ? "Save a new one from a project’s settings." : ""}</p>
      {templates.length === 0 ? (
        <p className="m-0 text-[13px] text-fg-3">No templates yet.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {templates.map((t) => (
            <li key={t.uuid} className="flex min-h-10 items-center gap-3 border-b border-line text-[13px]">
              <span className="min-w-0 flex-1 truncate text-fg">{t.name}</span>
              <span className="flex-none text-fg-3">{t.taskCount} {t.taskCount === 1 ? "task" : "tasks"}</span>
              {t.builtIn ? (
                <span className="flex-none text-fg-3">Built in</span>
              ) : (
                canEdit && (
                <Button variant="ghost" disabled={pending} aria-label={`Delete template ${t.name}`} onClick={() => remove(t.uuid)}>
                  Delete
                </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">{error}</p>
    </section>
  );
}
