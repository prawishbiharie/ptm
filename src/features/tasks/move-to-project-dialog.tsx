"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ProjectIcon } from "@/components/ui/project-icon";
import { cn } from "@/lib/cn";
import { safe } from "@/lib/safe-action";
import { listMoveTargetsAction, moveTaskToProjectAction, type MoveToProjectActionResult } from "./actions";

type Target = { uuid: string; name: string; key: string };

/**
 * "Move to project": pick another project, and the task (with its subtasks) goes there with a new key. Its status maps to
 * the status of the same name in the new project (else the first of the same category) and its section is dropped.
 */
export function MoveToProjectDialog({
  open,
  onOpenChange,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectUuid: string;
  taskUuid: string;
  title: string;
  onMoved: (result: Extract<MoveToProjectActionResult, { ok: true }>) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-5">
        {/* Mounted only while open, so every opening starts fresh and fetches the projects again. */}
        <MoveForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function MoveForm({
  projectUuid,
  taskUuid,
  title,
  onMoved,
  onClose,
}: {
  projectUuid: string;
  taskUuid: string;
  title: string;
  onMoved: (result: Extract<MoveToProjectActionResult, { ok: true }>) => void;
  onClose: () => void;
}) {
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let current = true;
    safe(listMoveTargetsAction)(projectUuid).then((result) => {
      if (!current) return;
      if (result.ok) setTargets(result.projects);
      else setError(result.error);
    });
    return () => {
      current = false;
    };
  }, [projectUuid]);

  function move() {
    if (!chosen) return;
    startTransition(async () => {
      const result = await safe(moveTaskToProjectAction)(projectUuid, taskUuid, chosen);
      if (!result.ok) return setError(result.error);
      onClose();
      onMoved(result);
    });
  }

  return (
    <>
        <DialogTitle>Move to project</DialogTitle>
        <DialogDescription className="mt-1.5">
          “{title}” and its subtasks get a new key in the project you pick. Their statuses carry over by name, and the section is cleared.
        </DialogDescription>
        <div role="radiogroup" aria-label="Project" className="mt-4 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {targets === null && !error && <p className="px-2 py-3 text-[13px] text-fg-3">Loading projects…</p>}
          {targets?.length === 0 && <p className="px-2 py-3 text-[13px] text-fg-3">There is no other project to move this to.</p>}
          {targets?.map((target) => (
            <button
              key={target.uuid}
              type="button"
              role="radio"
              aria-checked={chosen === target.uuid}
              onClick={() => setChosen(target.uuid)}
              className={cn(
                "touch-target flex items-center gap-2.5 rounded-control px-2 py-1.5 text-left text-sm text-fg outline-none hover:bg-hover focus-visible:ring-[3px] focus-visible:ring-accent-tint",
                chosen === target.uuid && "bg-accent-tint",
              )}
            >
              <ProjectIcon id={target.uuid} name={target.name} size={20} />
              <span className="min-w-0 flex-1 truncate">{target.name}</span>
              <span className="font-mono text-xs text-fg-3">{target.key}</span>
            </button>
          ))}
        </div>
        <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
          {error}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
          <Button variant="primary" onClick={move} disabled={!chosen || pending}>
            {pending ? "Moving…" : "Move"}
          </Button>
        </div>
    </>
  );
}
