import { Flag } from "lucide-react";
import { cn } from "@/lib/cn";
import { daysBetween, formatShortDate } from "@/lib/dates";
import { phaseCounts, type PhaseSummary } from "@/lib/phases";

/** "Apr 3 – Jun 30", "Due Jun 30", "From Apr 3", or nothing when the phase has no dates. */
export function phaseDates(phase: Pick<PhaseSummary, "startDate" | "targetDate">) {
  const { startDate, targetDate } = phase;
  if (startDate && targetDate) return `${formatShortDate(startDate)} – ${formatShortDate(targetDate)}`;
  if (targetDate) return `Due ${formatShortDate(targetDate)}`;
  if (startDate) return `From ${formatShortDate(startDate)}`;
  return "";
}

/** A thin bar with "3/8". Empty phases show no bar. */
export function PhaseProgressBar({ done, total, className }: { done: number; total: number; className?: string }) {
  if (total === 0) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-normal text-fg-3", className)}>
      <span aria-hidden="true" className="inline-block h-1.5 w-14 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
      <span>
        {done}/{total}
      </span>
      <span className="sr-only">done</span>
    </span>
  );
}

/**
 * What a List heading shows after a phase's name: its dates (red once the target date has passed while the phase is
 * still open), a "Completed" tag, and progress counted from the tasks on the page. Only spans, so it fits inside a button.
 */
export function PhaseMeta({
  phase,
  tasks,
  categoryOf,
  today,
}: {
  phase: PhaseSummary;
  tasks: Array<{ phaseUuid: string | null; statusUuid: string }>;
  categoryOf: Map<string, string>;
  today: string;
}) {
  const { total, done } = phaseCounts(tasks, phase.uuid, categoryOf);
  const late = !phase.completed && phase.targetDate !== null && daysBetween(today, phase.targetDate) < 0;
  const dates = phaseDates(phase);
  return (
    <>
      {phase.completed && <span className="rounded-full bg-s2 px-1.5 text-xs font-normal text-fg-3">Completed</span>}
      {dates && <span className={cn("text-xs font-normal", late ? "text-danger-text" : "text-fg-3")}>{late ? `${dates} · overdue` : dates}</span>}
      <PhaseProgressBar done={done} total={total} />
    </>
  );
}

/** A quiet "flag + name" tag for a task's phase on a List row or Board card. */
export function PhaseTag({ name, className }: { name: string; className?: string }) {
  return (
    <span title={`Phase: ${name}`} className={cn("inline-flex min-w-0 max-w-40 items-center gap-1 text-xs text-fg-3", className)}>
      <Flag size={11} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
      <span className="truncate">
        <span className="sr-only">Phase: </span>
        {name}
      </span>
    </span>
  );
}
