import "server-only";
import { rateLimit } from "./rate-limit";
import { requireUser } from "./session";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * How much one account may create or change, across all its Workspaces (so owning several does not multiply it).
 * A short window stops scripts and runaway loops; a daily one caps how much a single account can add to the database.
 * Set well above what a busy person does by hand.
 */
const budgets = {
  task: [
    { max: 150, windowMs: 10 * MINUTE },
    { max: 2000, windowMs: DAY },
  ],
  comment: [
    { max: 60, windowMs: 10 * MINUTE },
    { max: 600, windowMs: DAY },
  ],
  project: [
    { max: 20, windowMs: HOUR },
    { max: 100, windowMs: DAY },
  ],
  section: [
    { max: 60, windowMs: HOUR },
    { max: 300, windowMs: DAY },
  ],
  phase: [
    { max: 60, windowMs: HOUR },
    { max: 300, windowMs: DAY },
  ],
  label: [
    { max: 60, windowMs: HOUR },
    { max: 300, windowMs: DAY },
  ],
  status: [
    { max: 30, windowMs: HOUR },
    { max: 150, windowMs: DAY },
  ],
  // Edits, moves and completing tasks: each can add an activity row. Description autosaves count too.
  edit: [
    { max: 900, windowMs: 10 * MINUTE },
    { max: 15000, windowMs: DAY },
  ],
} satisfies Record<string, { max: number; windowMs: number }[]>;

export type ContentKind = keyof typeof budgets;

export const TOO_FAST = "You're doing that very quickly. Wait a few minutes and try again.";

/** Counts one action of this kind for the signed-in account. False when it is over a limit (the action must not happen). */
export async function withinContentLimit(kind: ContentKind): Promise<boolean> {
  const user = await requireUser();
  return budgets[kind].every((budget, i) => rateLimit(`content:${kind}:${i}:${user.id}`, budget));
}
