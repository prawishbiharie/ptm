"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DueChip } from "@/components/ui/due-chip";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ProjectIcon } from "@/components/ui/project-icon";
import { addDays } from "@/lib/dates";
import type { MyTask } from "@/server/tasks/my-tasks";

type Group = { id: string; title: string; tasks: MyTask[]; /** Earlier plans can be dropped as well as kept. */ droppable?: boolean };

/** Suggestions for today, each task in the first group it fits: unfinished from earlier days, overdue, due today, due in the next three days. */
function suggestionGroups(tasks: MyTask[], today: string): Group[] {
  const open = tasks.filter((t) => !t.done && t.planDate !== today);
  const soon = addDays(today, 3);
  const earlier = open.filter((t) => t.planDate !== null && t.planDate < today);
  const rest = open.filter((t) => !earlier.includes(t));
  return [
    { id: "earlier", title: "Planned earlier, not finished", tasks: earlier, droppable: true },
    { id: "overdue", title: "Overdue", tasks: rest.filter((t) => t.dueDate && t.dueDate < today) },
    { id: "today", title: "Due today", tasks: rest.filter((t) => t.dueDate === today) },
    { id: "soon", title: "Due in the next few days", tasks: rest.filter((t) => t.dueDate && t.dueDate > today && t.dueDate <= soon) },
  ].filter((g) => g.tasks.length > 0);
}

/**
 * The planning pass: pick what to work on today from what is overdue, due or left over from earlier days.
 * Adding and dropping only change the private My Day list, never the tasks.
 */
export function PlanMyDayDialog({
  open,
  onOpenChange,
  tasks,
  today,
  onAdd,
  onDrop,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: MyTask[];
  today: string;
  onAdd: (task: MyTask) => void;
  onDrop: (task: MyTask) => void;
}) {
  const groups = suggestionGroups(tasks, today);
  const due = groups.filter((g) => g.id === "earlier" || g.id === "overdue" || g.id === "today").flatMap((g) => g.tasks);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent placement="sheet" className="flex max-h-[80vh] max-w-xl flex-col p-0">
        <div className="flex-none px-5 pt-5">
          <DialogTitle>Plan my day</DialogTitle>
          <DialogDescription className="mt-1">Choose what you will work on today. This list is private to you.</DialogDescription>
          {due.length > 1 && (
            <Button variant="secondary" className="mt-3" onClick={() => due.forEach(onAdd)}>
              Add all {due.length} due and overdue
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-3">
          {groups.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-fg-3">Nothing to suggest. Add tasks from any list with the sun button.</p>
          ) : (
            groups.map((group) => (
              <section key={group.id} className="mt-2">
                <h3 className="m-0 flex h-8 items-center px-2 text-[13px] font-medium text-fg">
                  {group.title}
                  <span className="ml-2 font-normal text-fg-3">{group.tasks.length}</span>
                </h3>
                <ul className="m-0 list-none p-0">
                  {group.tasks.map((task) => (
                    <li key={task.uuid} className="flex min-h-10 items-center gap-2 rounded-control px-2 hover:bg-hover">
                      <ProjectIcon id={task.project.uuid} name={task.project.name} size={14} />
                      <span className="min-w-0 flex-1 truncate text-sm text-fg">{task.title}</span>
                      {task.dueDate && <DueChip date={task.dueDate} today={today} />}
                      {group.droppable && (
                        <Button variant="ghost" aria-label={`Drop ${task.title} from My Day`} title="Drop" onClick={() => onDrop(task)}>
                          <X size={14} strokeWidth={1.75} aria-hidden="true" />
                        </Button>
                      )}
                      <Button variant="secondary" aria-label={`Add ${task.title} to My Day`} onClick={() => onAdd(task)}>
                        <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                        Add
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
        <div className="flex flex-none justify-end border-t border-line px-5 py-3">
          <DialogClose render={<Button variant="primary" />}>Done</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
