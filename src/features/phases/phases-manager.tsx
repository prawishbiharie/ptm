"use client";

import { useState, useTransition } from "react";
import { Flag, MoreHorizontal, Plus } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { daysBetween } from "@/lib/dates";
import { MAX_PHASE_NAME_LENGTH, type PhaseProgress } from "@/lib/phases";
import { safe } from "@/lib/safe-action";
import { useToday } from "@/features/tasks/use-today";
import { PhaseProgressBar, phaseDates } from "./phase-meta";
import { completePhaseAction, createPhaseAction, deletePhaseAction, reopenPhaseAction, updatePhaseAction } from "./actions";

const inputClass =
  "h-10 w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-tint";

/** Start and target date inputs, side by side. Both may stay empty. */
function DateFields({
  start,
  target,
  onStart,
  onTarget,
  idPrefix,
}: {
  start: string;
  target: string;
  onStart: (value: string) => void;
  onTarget: (value: string) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 @max-[600px]:grid-cols-1">
      <div>
        <label htmlFor={`${idPrefix}-start`} className="text-xs text-fg-3">
          Start date (optional)
        </label>
        <input id={`${idPrefix}-start`} type="date" value={start} onChange={(e) => onStart(e.target.value)} className={cn(inputClass, "mt-1")} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-target`} className="text-xs text-fg-3">
          Target date (optional)
        </label>
        <input id={`${idPrefix}-target`} type="date" value={target} onChange={(e) => onTarget(e.target.value)} className={cn(inputClass, "mt-1")} />
      </div>
    </div>
  );
}

/** "New phase" in the page header: opens a dialog with the name and the optional dates. */
export function NewPhaseButton({ projectUuid }: { projectUuid: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
        New phase
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md p-5">
          {/* Mounted only while open, so every opening starts with an empty form. */}
          {open && <NewPhaseForm projectUuid={projectUuid} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewPhaseForm({ projectUuid, onDone }: { projectUuid: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [target, setTarget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await safe(createPhaseAction)(projectUuid, name, start || null, target || null);
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogTitle>New phase</DialogTitle>
      <input
        autoFocus
        value={name}
        maxLength={MAX_PHASE_NAME_LENGTH}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        aria-label="Phase name"
        placeholder="Planning, Launch, Version 2.3.1…"
        className={cn(inputClass, "mt-3")}
      />
      <div className="mt-3">
        <DateFields start={start} target={target} onStart={setStart} onTarget={setTarget} idPrefix="new-phase" />
      </div>
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
        {error}
      </p>
      <div className="mt-2 flex justify-end gap-2">
        <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
        <Button variant="primary" type="submit" disabled={pending || name.trim() === ""}>
          {pending ? "Adding…" : "Add phase"}
        </Button>
      </div>
    </form>
  );
}

function PhaseRow({ projectUuid, phase, others, canEdit, today }: { projectUuid: string; phase: PhaseProgress; others: PhaseProgress[]; canEdit: boolean; today: string }) {
  const [dialog, setDialog] = useState<"edit" | "complete" | "delete" | null>(null);
  const [name, setName] = useState(phase.name);
  const [start, setStart] = useState(phase.startDate ?? "");
  const [target, setTarget] = useState(phase.targetDate ?? "");
  const [moveTo, setMoveTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = phase.total - phase.done;
  const late = !phase.completed && phase.targetDate !== null && daysBetween(today, phase.targetDate) < 0;
  const dates = phaseDates(phase);
  const openTargets = others.filter((p) => !p.completed);

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) setDialog(null);
      else setError(result.error);
    });
  }

  return (
    <li className="flex items-center gap-3 border-b border-line px-1 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className={cn("min-w-0 truncate text-sm font-medium", phase.completed ? "text-fg-3" : "text-fg")}>{phase.name}</span>
          {phase.completed && <span className="rounded-full bg-neutral-tint px-1.5 text-xs text-fg-3">Completed</span>}
          {dates && <span className={cn("text-xs", late ? "text-danger-text" : "text-fg-3")}>{late ? `${dates} · overdue` : dates}</span>}
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          {phase.total === 0 ? <span className="text-xs text-fg-3">No tasks yet</span> : <PhaseProgressBar done={phase.done} total={phase.total} />}
          {!phase.completed && open > 0 && phase.total > 0 && <span className="text-xs text-fg-3">{open} open</span>}
        </div>
      </div>
      {canEdit && (
        <>
          <Menu>
            <MenuTrigger render={<IconButton label={`Actions for phase ${phase.name}`} />}>
              <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onClick={() => {
                  setName(phase.name);
                  setStart(phase.startDate ?? "");
                  setTarget(phase.targetDate ?? "");
                  setError(null);
                  setDialog("edit");
                }}
              >
                Edit phase
              </MenuItem>
              {phase.completed ? (
                <MenuItem onClick={() => run(() => safe(reopenPhaseAction)(projectUuid, phase.uuid))}>Reopen phase</MenuItem>
              ) : (
                <MenuItem
                  onClick={() => {
                    setMoveTo("");
                    setError(null);
                    setDialog("complete");
                  }}
                >
                  Complete phase
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuItem
                destructive
                onClick={() => {
                  setError(null);
                  setDialog("delete");
                }}
              >
                Delete phase
              </MenuItem>
            </MenuContent>
          </Menu>

          <Dialog open={dialog === "edit"} onOpenChange={(next) => !next && setDialog(null)}>
            <DialogContent className="max-w-md p-5">
              <DialogTitle>Edit phase</DialogTitle>
              <form
                className="mt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  run(() => safe(updatePhaseAction)(projectUuid, phase.uuid, name, start || null, target || null));
                }}
              >
                <input autoFocus value={name} maxLength={MAX_PHASE_NAME_LENGTH} onChange={(e) => setName(e.target.value)} aria-label="Phase name" className={inputClass} />
                <div className="mt-3">
                  <DateFields start={start} target={target} onStart={setStart} onTarget={setTarget} idPrefix={`edit-${phase.uuid}`} />
                </div>
                <p role="status" className="mt-1.5 min-h-4 text-xs text-danger-text">
                  {error}
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
                  <Button variant="primary" type="submit" disabled={pending || name.trim() === ""}>
                    Save
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={dialog === "complete"} onOpenChange={(next) => !next && setDialog(null)}>
            <DialogContent className="max-w-md p-5">
              <DialogTitle>Complete “{phase.name}”?</DialogTitle>
              <DialogDescription className="mt-1.5">
                {open > 0
                  ? `${open} ${open === 1 ? "task is" : "tasks are"} still open. Leave ${open === 1 ? "it" : "them"} here, or move ${open === 1 ? "it" : "them"} on to another phase.`
                  : "Every task in this phase is done. You can reopen it later."}
              </DialogDescription>
              {open > 0 && (
                <div className="mt-3">
                  <label htmlFor={`move-${phase.uuid}`} className="text-xs text-fg-3">
                    Open tasks
                  </label>
                  <select id={`move-${phase.uuid}`} value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className={cn(inputClass, "mt-1")}>
                    <option value="">Leave in this phase</option>
                    {openTargets.map((p) => (
                      <option key={p.uuid} value={p.uuid}>
                        Move to {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <p role="status" className="mt-1.5 min-h-4 text-xs text-danger-text">
                {error}
              </p>
              <div className="mt-3 flex justify-end gap-2">
                <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
                <Button variant="primary" disabled={pending} onClick={() => run(() => safe(completePhaseAction)(projectUuid, phase.uuid, open > 0 && moveTo ? moveTo : null))}>
                  Complete phase
                </Button>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={dialog === "delete"} onOpenChange={(next) => !next && setDialog(null)}>
            <DialogContent className="max-w-sm p-5">
              <DialogTitle>Delete this phase?</DialogTitle>
              <DialogDescription className="mt-1.5">
                “{phase.name}” will be deleted. Its {phase.total === 1 ? "task stays" : "tasks stay"} in the project, with no phase. This cannot be undone.
              </DialogDescription>
              <p role="status" className="mt-1.5 min-h-4 text-xs text-danger-text">
                {error}
              </p>
              <div className="mt-3 flex justify-end gap-2">
                <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
                <Button variant="danger" disabled={pending} onClick={() => run(() => safe(deletePhaseAction)(projectUuid, phase.uuid))}>
                  Delete phase
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </li>
  );
}

/** The Phases page body: the open phases with their progress, then the completed ones. Guests only read. */
export function PhasesManager({ projectUuid, phases, canEdit, serverToday }: { projectUuid: string; phases: PhaseProgress[]; canEdit: boolean; serverToday: string }) {
  const today = useToday(serverToday);
  const open = phases.filter((p) => !p.completed);
  const completed = phases.filter((p) => p.completed);
  return (
    <div>
      {phases.length === 0 ? (
        <EmptyState
          icon={<Flag size={20} strokeWidth={1.75} aria-hidden="true" />}
          title="No phases yet"
          description="Phases split a project into stages, such as Planning, Build and Launch, or Version 1.0 and 2.0. Use New phase, then put tasks in it from the task panel, or type ^name when you add a task."
        />
      ) : (
        <>
          <ul>
            {open.map((phase) => (
              <PhaseRow key={phase.uuid} projectUuid={projectUuid} phase={phase} others={phases.filter((p) => p.uuid !== phase.uuid)} canEdit={canEdit} today={today} />
            ))}
          </ul>
          {completed.length > 0 && (
            <section aria-labelledby="completed-phases" className="mt-6">
              <h2 id="completed-phases" className="m-0 border-b border-line pb-2 text-[13px] font-medium text-fg-2">
                Completed
              </h2>
              <ul>
                {completed.map((phase) => (
                  <PhaseRow key={phase.uuid} projectUuid={projectUuid} phase={phase} others={phases.filter((p) => p.uuid !== phase.uuid)} canEdit={canEdit} today={today} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
