"use client";

import { describeRecurrence } from "@/lib/recurrence";
import { createContext, useContext, useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useToast } from "@/features/shell/toast";
import { useModKey } from "@/lib/use-mod-key";
import { Calendar, Plus, User } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { LabelChip } from "@/components/ui/label-chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DueChip } from "@/components/ui/due-chip";
import { Kbd } from "@/components/ui/kbd";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { ProjectIcon } from "@/components/ui/project-icon";
import { localToday } from "@/lib/dates";
import { parseQuickAdd, type QuickAddLabel, type QuickAddPerson, type QuickAddPhase, type QuickAddProject, type QuickAddSection } from "@/lib/quick-add";
import { priorityLabel } from "@/lib/task-fields";
import { createTaskAction } from "./actions";
import { safe } from "@/lib/safe-action";

const LAST_PROJECT_KEY = "ptm.quickAdd.lastProject";

/** The project the last task was added to from this browser, if any (the box is only mounted in the browser). */
function readLastProject(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

function rememberLastProject(uuid: string) {
  try {
    window.localStorage.setItem(LAST_PROJECT_KEY, uuid);
  } catch {
    // Storage can be blocked; the default order still applies.
  }
}

/** Where a task opened from a Board column or a List section should land: that project, in that status and/or section. */
export type QuickAddTarget = {
  projectUuid: string;
  statusUuid?: string;
  statusName?: string;
  sectionUuid?: string;
  sectionName?: string;
  phaseUuid?: string;
  phaseName?: string;
};

/** What to open the box with: a column's project and status, and/or some text already typed. */
export type QuickAddOptions = { target?: QuickAddTarget; text?: string; dueDate?: string };

const QuickAddContext = createContext<{ open: (options?: QuickAddOptions) => void } | null>(null);

/** Opens the quick-add box from anywhere inside the app shell. */
export function useQuickAdd() {
  const context = useContext(QuickAddContext);
  if (!context) throw new Error("useQuickAdd must be used inside QuickAddProvider");
  return context;
}

/** Whether a key press happened while the user is typing, when single-key shortcuts must stay quiet. */
function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

/**
 * Holds the quick-add box for the whole shell: `C` or the sidebar's New task button opens it.
 * Tasks go to the project named with `#project`, else the project on screen, else General.
 */
export function QuickAddProvider({
  projects,
  people,
  meUuid,
  labels,
  sections,
  phases,
  children,
}: {
  projects: QuickAddProject[];
  people: QuickAddPerson[];
  /** The signed-in member, so `+me` works. */
  meUuid: string;
  labels: QuickAddLabel[];
  sections: QuickAddSection[];
  phases: QuickAddPhase[];
  children: React.ReactNode;
}) {
  // The project on screen (`/projects/<uuid>`), if any.
  const pathname = usePathname();
  const defaultProjectUuid = /^\/projects\/([0-9a-f-]{36})$/i.exec(pathname)?.[1] ?? null;
  // A task added from My Tasks is meant for yourself; unassigned, it would not show up there.
  // Alone in the Workspace, every task is yours, wherever you add it.
  const assignToMe = pathname === "/my-tasks" || people.length === 1;
  const [isOpen, setIsOpen] = useState(false);
  const [today, setToday] = useState("");
  const [target, setTarget] = useState<QuickAddTarget | null>(null);
  const [initialText, setInitialText] = useState("");
  const [presetDue, setPresetDue] = useState<string | null>(null);
  // Each opening gets a fresh dialog, so the text it starts with is simply its initial state.
  const [session, setSession] = useState(0);

  const value = useMemo(
    () => ({
      open: (options?: QuickAddOptions) => {
        setToday(localToday());
        setTarget(options?.target ?? null);
        setInitialText(options?.text ?? "");
        setPresetDue(options?.dueDate ?? null);
        setSession((n) => n + 1);
        setIsOpen(true);
      },
    }),
    [],
  );

  // `C` opens the box, except while typing somewhere or while it is already open.
  useEffect(() => {
    if (isOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "c" || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      event.preventDefault();
      value.open();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, value]);

  return (
    <QuickAddContext.Provider value={value}>
      {children}
      <QuickAddDialog
        key={session}
        initialText={initialText}
        presetDue={presetDue}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        projects={projects}
        people={people}
        meUuid={meUuid}
        labels={labels}
        sections={sections}
        phases={phases}
        defaultProjectUuid={defaultProjectUuid}
        assignToMe={assignToMe}
        today={today}
        target={target}
      />
    </QuickAddContext.Provider>
  );
}

/** "Add a task" for an empty project: opens quick-add aimed at that project. */
export function AddTaskButton({ projectUuid }: { projectUuid: string }) {
  const { open } = useQuickAdd();
  return (
    <Button variant="secondary" onClick={() => open({ target: { projectUuid } })}>
      <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
      Add a task
    </Button>
  );
}

/** The sidebar's one primary button. */
export function NewTaskButton() {
  const { open } = useQuickAdd();
  return (
    <Button variant="primary" size="lg" onClick={() => open()} className="w-full justify-start">
      <Plus size={16} strokeWidth={2} aria-hidden="true" />
      <span className="flex-1 text-left">New task</span>
    </Button>
  );
}

function QuickAddDialog({
  initialText,
  presetDue,
  isOpen,
  onOpenChange,
  projects,
  people,
  meUuid,
  labels,
  sections,
  phases,
  defaultProjectUuid,
  assignToMe,
  today,
  target,
}: {
  initialText: string;
  /** A due date the box was opened for (a Calendar day); a date typed in the line wins over it. */
  presetDue: string | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  projects: QuickAddProject[];
  people: QuickAddPerson[];
  meUuid: string;
  labels: QuickAddLabel[];
  sections: QuickAddSection[];
  phases: QuickAddPhase[];
  defaultProjectUuid: string | null;
  assignToMe: boolean;
  today: string;
  target: QuickAddTarget | null;
}) {
  const router = useRouter();
  const showToast = useToast();
  const modKey = useModKey();
  const [text, setText] = useState(initialText);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  // Away from a project's page the task goes to the project you last added one to, then to General, then to the first project.
  const lastUsedUuid = readLastProject();
  const fallback =
    projects.find((p) => p.uuid === target?.projectUuid) ??
    projects.find((p) => p.uuid === defaultProjectUuid) ??
    projects.find((p) => p.uuid === lastUsedUuid) ??
    projects.find((p) => p.key === "GEN") ??
    projects[0];
  const parsed = useMemo(
    () => parseQuickAdd(text, { projects, people, meUuid, labels, sections, phases, defaultProjectUuid: fallback?.uuid ?? null, today: today || "1970-01-01" }),
    [text, projects, people, meUuid, labels, sections, phases, fallback?.uuid, today],
  );
  const project = parsed.project ?? fallback;
  const me = assignToMe ? people.find((p) => p.uuid === meUuid) : undefined;
  const assignees = parsed.assignees.length > 0 ? parsed.assignees : me ? [me] : [];
  // A column's status or a section's name only applies while the task still goes to that project (`#other` overrides it).
  const sameProject = target && project?.uuid === target.projectUuid ? target : null;
  const status = sameProject?.statusUuid ? { uuid: sameProject.statusUuid, name: sameProject.statusName ?? "" } : null;
  // A `/section` typed in the line wins over the one the box was opened for.
  const section = parsed.section ?? (sameProject?.sectionUuid ? { uuid: sameProject.sectionUuid, name: sameProject.sectionName ?? "" } : null);

  // Likewise a `^phase` typed in the line wins over the phase the box was opened for.
  const phase = parsed.phase ?? (sameProject?.phaseUuid ? { uuid: sameProject.phaseUuid, name: sameProject.phaseName ?? "" } : null);

  const dueDate = parsed.dueDate ?? presetDue;

  function submit(keepOpen: boolean) {
    if (pending) return;
    if (!project) return setMessage({ kind: "error", text: "There is no project to add this task to." });
    if (!parsed.title) return setMessage({ kind: "error", text: "Enter a task title." });

    startTransition(async () => {
      const result = await safe(createTaskAction)({
        projectUuid: project.uuid,
        title: parsed.title,
        priority: parsed.priority ?? "none",
        dueDate,
        recurrence: parsed.recurrence,
        assigneeUuids: assignees.map((p) => p.uuid),
        labelUuids: parsed.labels.map((l) => l.uuid),
        statusUuid: status?.uuid ?? null,
        sectionUuid: section?.uuid ?? null,
        phaseUuid: phase?.uuid ?? null,
      });
      if (!result.ok) return setMessage({ kind: "error", text: result.error });
      rememberLastProject(project.uuid);
      setText("");
      // Off the project's own page the new task is out of sight, so say where it went and offer to open it.
      if (project.uuid !== defaultProjectUuid) {
        const href = `/projects/${project.uuid}?task=${result.uuid}`;
        showToast({ message: `Created ${result.key} in ${project.name}`, actionLabel: "Open", onAction: () => router.push(href) });
      }
      if (keepOpen) setMessage({ kind: "success", text: `Created ${result.key}` });
      else {
        setMessage(null);
        onOpenChange(false);
      }
    });
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setText("");
          setMessage(null);
        }
      }}
    >
      <DialogContent placement="sheet" className="max-w-xl">
        <DialogTitle className="sr-only">New task</DialogTitle>
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-line-strong md:hidden" />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit(false);
          }}
        >
          <div className="px-5 pt-5">
            <input
              autoFocus
              aria-label="Task title"
              placeholder="Task title, e.g. Fix login bug #web p2 tomorrow"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setMessage(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  submit(true);
                }
              }}
              className="h-10 w-full bg-transparent text-base text-fg outline-none placeholder:text-fg-3"
            />
            <div className="mt-3 flex min-h-7 flex-wrap items-center gap-1.5">
              {project && (
                <Chip>
                  <ProjectIcon id={project.uuid} name={project.name} size={16} />
                  {project.name}
                </Chip>
              )}
              {status && <Chip>{status.name}</Chip>}
              {section && <Chip>{section.name}</Chip>}
              {phase && <Chip>{phase.name}</Chip>}
              {parsed.priority && (
                <Chip>
                  <PriorityFlag priority={parsed.priority} variant="full" />
                  {priorityLabel[parsed.priority]}
                </Chip>
              )}
              {dueDate && <DueChip date={dueDate} today={today} className="h-7 px-2 text-[13px]" />}
              {parsed.recurrence && <Chip>{describeRecurrence(parsed.recurrence, dueDate)}</Chip>}
              {assignees.map((person) => (
                <Chip key={person.uuid}>
                  <Avatar name={person.name} id={person.uuid} size={16} />
                  {person.uuid === meUuid ? "You" : person.name}
                </Chip>
              ))}
              {parsed.labels.map((label) => (
                <LabelChip key={label.uuid} label={label} className="h-7 px-2 text-[13px]" />
              ))}
              {!dueDate && assignees.length === 0 && !parsed.priority && parsed.labels.length === 0 && !section && !phase && (
                <span className="flex items-center gap-1.5 text-xs text-fg-3">
                  <Calendar size={12} strokeWidth={1.75} aria-hidden="true" />
                  <User size={12} strokeWidth={1.75} aria-hidden="true" />
                  Add <code className="font-mono">#project</code> <code className="font-mono">+person</code> <code className="font-mono">@label</code> <code className="font-mono">/section</code> <code className="font-mono">^phase</code>{" "}
                  <code className="font-mono">p1</code> or a date like <code className="font-mono">tomorrow</code>
                </span>
              )}
            </div>
            {parsed.unmatched.length > 0 && (
              <p className="mt-2 text-xs text-fg-3">
                {parsed.unmatched.map((u) => `No ${u.kind === "person" ? "person" : u.kind} “${u.name}”${u.kind === "section" || u.kind === "phase" ? " in this project" : ""}`).join(". ")}. {parsed.unmatched.length === 1 ? "It stays" : "They stay"} in the title.
              </p>
            )}
            <p role="status" className={`mt-2 min-h-4 text-xs ${message?.kind === "error" ? "text-danger-text" : "text-success-text"}`}>
              {message?.text}
            </p>
          </div>
          <div className="flex items-center gap-3 border-t border-line px-5 py-3">
            <span className="mr-auto flex items-center gap-1.5 text-xs text-fg-3 max-md:hidden">
              <Kbd>Enter</Kbd> create <Kbd>{modKey} Enter</Kbd> create another
            </span>
            <DialogClose render={<Button variant="secondary" className="max-md:h-11 max-md:px-5" />}>Cancel</DialogClose>
            <Button type="submit" variant="primary" disabled={pending} className="max-md:h-11 max-md:flex-1">
              Create task
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-neutral-tint px-2 text-[13px] text-fg">{children}</span>;
}
