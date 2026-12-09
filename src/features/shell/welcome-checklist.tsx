"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "@/components/ui/button";
import { useNewProject } from "@/features/projects/new-project";
import { useQuickAdd } from "@/features/tasks/quick-add";
import { dismissOnboardingAction } from "./actions";
import { safe } from "@/lib/safe-action";

const rowClass =
  "flex min-h-8 w-full items-center gap-2.5 rounded-control px-2 text-left text-[13px] outline-none transition-colors hover:bg-hover focus-visible:bg-hover max-md:min-h-11";

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={cn("flex size-4 flex-none items-center justify-center rounded-full border", done ? "border-success bg-success text-s0" : "border-line-strong")}
      >
        {done && <Check size={11} strokeWidth={3} />}
      </span>
      <span className={cn("min-w-0 flex-1", done ? "text-fg-3 line-through" : "text-fg-2")}>{children}</span>
      {done && <span className="sr-only">Done</span>}
    </>
  );
}

/**
 * The welcome checklist at the bottom of the sidebar for someone who just created their Workspace: add a task, create
 * a project, invite a teammate (optional). Each step opens the thing that does it; the X closes the checklist for good.
 * The steps tick themselves from what exists in the Workspace, and the checklist goes away once all three are done.
 */
export function WelcomeChecklist({ progress }: { progress: { task: boolean; project: boolean; invite: boolean } }) {
  const quickAdd = useQuickAdd();
  const newProject = useNewProject();
  const [hidden, setHidden] = useState(false);
  const [, startTransition] = useTransition();
  if (hidden) return null;
  const done = [progress.task, progress.project, progress.invite].filter(Boolean).length;

  return (
    <section aria-labelledby="welcome-title" className="mt-2 rounded-dialog border border-line bg-s0 p-2">
      <div className="flex items-center justify-between pl-2">
        <div>
          <h2 id="welcome-title" className="m-0 text-[13px] font-medium text-fg">
            Get started
          </h2>
          <p className="m-0 text-xs text-fg-3">{done} of 3</p>
        </div>
        <IconButton
          label="Close the checklist"
          onClick={() => {
            setHidden(true);
            startTransition(() => void safe(dismissOnboardingAction)());
          }}
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </IconButton>
      </div>
      <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
        <li>
          <button type="button" className={rowClass} onClick={() => quickAdd.open()}>
            <Step done={progress.task}>Add your first task</Step>
          </button>
        </li>
        <li>
          <button type="button" className={rowClass} onClick={() => newProject.open()}>
            <Step done={progress.project}>Create a project</Step>
          </button>
        </li>
        <li>
          <Link href="/members" className={rowClass}>
            <Step done={progress.invite}>Invite a teammate</Step>
          </Link>
        </li>
      </ul>
    </section>
  );
}
