"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useNewProject } from "@/features/projects/new-project";
import { safe } from "@/lib/safe-action";
import type { TemplateSummary } from "@/server/projects/templates";
import { deleteTemplateAction, duplicateTemplateAction } from "./actions";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "5 statuses · 3 sections · 24 tasks", leaving out what the template does not have. */
export function templateCounts(t: Pick<TemplateSummary, "statusCount" | "sectionCount" | "phaseCount" | "taskCount" | "subtaskCount">) {
  return [
    plural(t.statusCount, "status", "statuses"),
    t.sectionCount > 0 ? plural(t.sectionCount, "section", "sections") : null,
    t.phaseCount > 0 ? plural(t.phaseCount, "phase", "phases") : null,
    t.taskCount > 0 ? plural(t.taskCount, "task", "tasks") : "no tasks",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** One template in the gallery: opens its page, "Use template" starts a project from it, and the menu duplicates or deletes it. */
export function TemplateCard({ template, canEdit, canUse }: { template: TemplateSummary; canEdit: boolean; canUse: boolean }) {
  const router = useRouter();
  const { openFromTemplate } = useNewProject();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function duplicate() {
    setError(null);
    startTransition(async () => {
      const result = await safe(duplicateTemplateAction)(template.uuid);
      if (result.ok) router.push(`/templates/${result.uuid}`);
      else setError(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await safe(deleteTemplateAction)(template.uuid);
      if (result.ok) {
        setConfirmingDelete(false);
        router.refresh();
      } else {
        setConfirmingDelete(false);
        setError(result.error);
      }
    });
  }

  return (
    <li className="relative flex flex-col rounded-card border border-line bg-s1 p-4 transition-colors hover:border-line-strong">
      <div className="flex items-start gap-2">
        <h3 className="m-0 min-w-0 flex-1 text-[15px] font-medium text-fg">
          {/* The whole card is the link (stretched); the buttons below sit above it. */}
          <Link href={`/templates/${template.uuid}`} className="outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:outline-2 focus-visible:after:outline-accent">
            {template.name}
          </Link>
        </h3>
        {canEdit && (
          <Menu>
            <MenuTrigger render={<IconButton label={`Actions for template ${template.name}`} className="relative -mr-1 -mt-1" />}>
              <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onClick={() => router.push(`/templates/${template.uuid}`)}>{template.builtIn ? "View" : "Edit"}</MenuItem>
              <MenuItem onClick={duplicate} disabled={pending}>
                {template.builtIn ? "Duplicate to edit" : "Duplicate"}
              </MenuItem>
              {!template.builtIn && (
                <>
                  <MenuSeparator />
                  <MenuItem onClick={() => setConfirmingDelete(true)}>Delete</MenuItem>
                </>
              )}
            </MenuContent>
          </Menu>
        )}
      </div>
      {template.description && <p className="m-0 mt-1 text-[13px] text-fg-2">{template.description}</p>}
      <p className="m-0 mt-2 text-xs text-fg-3">{templateCounts(template)}</p>
      {error && (
        <p role="alert" className="m-0 mt-2 text-xs text-danger-text">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-1 items-end">
        {canUse && (
          <Button variant="secondary" className="relative" onClick={() => openFromTemplate(template.uuid)}>
            Use template
          </Button>
        )}
      </div>

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete “{template.name}”?</DialogTitle>
          <DialogDescription className="mt-1.5">Projects already made from it are not changed. This cannot be undone.</DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" onClick={remove} disabled={pending}>
              {pending ? "Deleting…" : "Delete template"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </li>
  );
}
