import type { TemplateSnapshot } from "@/lib/project-template";

/**
 * Templates that ship with PTM itself, so every installation has them from the start. They live in code, not in the
 * database: they cannot be edited or deleted, they need no setup, and an update of PTM brings new or better ones to
 * everyone. Ids start with `std:` so they never clash with a saved template's uuid. Tasks carry no people or dates;
 * due dates are days after the start date. Wording is plain and general (PTM is not only for software teams).
 */
export const STANDARD_TEMPLATE_PREFIX = "std:";

type Task = TemplateSnapshot["tasks"][number];
type Sub = Task["subtasks"][number];

const sub = (title: string, dueOffset: number | null = null): Sub => ({ title, priority: "none", statusIndex: 0, labels: [], dueOffset, description: null });
const task = (title: string, section: number | null, dueOffset: number | null, subtasks: Sub[] = [], priority: Task["priority"] = "none"): Task => ({
  title,
  priority,
  statusIndex: 0,
  sectionIndex: section,
  phaseIndex: null,
  labels: [],
  dueOffset,
  description: null,
  subtasks,
});

const basic = [
  { name: "To do", category: "not_started", isDefault: true },
  { name: "In progress", category: "active", isDefault: false },
  { name: "Done", category: "done", isDefault: false },
  { name: "Canceled", category: "canceled", isDefault: false },
] as const;

export type StandardTemplate = { id: string; name: string; summary: string; snapshot: TemplateSnapshot };

type RawTemplate = Omit<StandardTemplate, "snapshot"> & { snapshot: Omit<TemplateSnapshot, "phases"> };

const raw: RawTemplate[] = [
  {
    id: "std:software",
    name: "Software project",
    summary: "Backlog to release, with a review step",
    snapshot: {
      statuses: [
        { name: "Backlog", category: "not_started", isDefault: true },
        { name: "In progress", category: "active", isDefault: false },
        { name: "In review", category: "active", isDefault: false },
        { name: "Done", category: "done", isDefault: false },
        { name: "Canceled", category: "canceled", isDefault: false },
      ],
      sections: ["Planning", "Build", "Release"],
      tasks: [
        task("Write the project brief", 0, 2, [sub("Goals and scope"), sub("Who it is for")], "high"),
        task("Break the work into tasks", 0, 4),
        task("Set up the repository and environments", 1, 5),
        task("Build the first working version", 1, 14, [sub("Core feature"), sub("Error handling")]),
        task("Test and fix bugs", 1, 21),
        task("Write the release notes", 2, 24),
        task("Release", 2, 28, [], "high"),
        task("Review how it went", 2, 35),
      ],
    },
  },
  {
    id: "std:marketing",
    name: "Marketing campaign",
    summary: "Plan, create, launch and measure",
    snapshot: {
      statuses: [...basic],
      sections: ["Plan", "Create", "Launch", "Measure"],
      tasks: [
        task("Define the goal and audience", 0, 2, [sub("Pick one measurable goal"), sub("Describe the audience")], "high"),
        task("Set the budget and schedule", 0, 4),
        task("Write the key message", 1, 7),
        task("Design the visuals", 1, 12),
        task("Prepare the emails and posts", 1, 14),
        task("Review and approve everything", 1, 16, [], "high"),
        task("Launch the campaign", 2, 18, [], "high"),
        task("Answer comments and replies", 2, 21),
        task("Collect the results", 3, 32),
        task("Write a short report", 3, 35),
      ],
    },
  },
  {
    id: "std:onboarding",
    name: "Client onboarding",
    summary: "Welcome a new client from kickoff to first delivery",
    snapshot: {
      statuses: [...basic],
      sections: ["Before kickoff", "Kickoff", "First delivery"],
      tasks: [
        task("Send the welcome message", 0, 0),
        task("Sign the agreement", 0, 3, [], "high"),
        task("Collect access and materials", 0, 5, [sub("Logins"), sub("Brand files"), sub("Contacts")]),
        task("Hold the kickoff meeting", 1, 7, [sub("Share the agenda"), sub("Write down decisions")]),
        task("Agree on the plan and milestones", 1, 8),
        task("Deliver the first piece of work", 2, 21, [], "high"),
        task("Ask for feedback", 2, 24),
      ],
    },
  },
  {
    id: "std:event",
    name: "Event planning",
    summary: "From venue and invitations to the day itself",
    snapshot: {
      statuses: [...basic],
      sections: ["Planning", "Preparation", "Event day", "After"],
      tasks: [
        task("Set the date, budget and guest list", 0, 3, [], "high"),
        task("Book the venue", 0, 10, [], "high"),
        task("Plan the program", 0, 14),
        task("Send the invitations", 1, 21),
        task("Arrange food, drinks and equipment", 1, 35, [sub("Catering"), sub("Sound and screens")]),
        task("Confirm everyone who is coming", 1, 49),
        task("Set up the room", 2, 60),
        task("Welcome the guests", 2, 60),
        task("Thank the guests and the team", 3, 62),
        task("Collect feedback and review the budget", 3, 70),
      ],
    },
  },
  {
    id: "std:weekly",
    name: "Weekly planning",
    summary: "A simple routine for a team's week",
    snapshot: {
      statuses: [...basic],
      sections: ["Monday", "During the week", "Friday"],
      tasks: [
        task("Choose this week's priorities", 0, 0, [], "high"),
        task("Review last week's open tasks", 0, 0),
        task("Quick check-in with the team", 1, 2),
        task("Clear blockers", 1, 3),
        task("Write the weekly update", 2, 4),
        task("Tidy the task list for next week", 2, 4),
      ],
    },
  },
];

/** The standard templates, as a snapshot each (none has phases yet). */
export const standardTemplates: StandardTemplate[] = raw.map((t) => ({ ...t, snapshot: { phases: [], ...t.snapshot } }));

/** A standard template by id, or undefined. */
export function findStandardTemplate(id: string) {
  return standardTemplates.find((t) => t.id === id);
}
