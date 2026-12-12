/** A phase of a project as the UI sees it (public id only). Phases are stages of the work; a task is in at most one. */
export type PhaseSummary = {
  uuid: string;
  name: string;
  /** Plain calendar days ("YYYY-MM-DD"), or null. */
  startDate: string | null;
  targetDate: string | null;
  /** True once the phase was completed (see `completePhase`). */
  completed: boolean;
};

/** A phase with how far along it is. Canceled tasks are left out of both counts. */
export type PhaseProgress = PhaseSummary & { total: number; done: number };

/** The longest phase name, in characters. */
export const MAX_PHASE_NAME_LENGTH = 80;

/** Trims a phase name and collapses runs of spaces. */
export function cleanPhaseName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

/** Stands for "no phase" as a group key in the List and in the filter. */
export const NO_PHASE = "no-phase";

/** How many of a phase's tasks are done: Canceled tasks do not count, as in the Phases page. */
export function phaseCounts(
  tasks: Array<{ phaseUuid: string | null; statusUuid: string }>,
  phaseUuid: string,
  categoryOf: Map<string, string>,
) {
  let total = 0;
  let done = 0;
  for (const t of tasks) {
    if (t.phaseUuid !== phaseUuid) continue;
    const category = categoryOf.get(t.statusUuid);
    if (category === "canceled") continue;
    total += 1;
    if (category === "done") done += 1;
  }
  return { total, done };
}
