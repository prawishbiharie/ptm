"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { MAX_TEMPLATE_DESCRIPTION_LENGTH, MAX_TEMPLATE_NAME_LENGTH } from "@/lib/project-template";
import { safe } from "@/lib/safe-action";
import type { TemplateOption } from "@/server/projects/templates";
import { createTemplateAction } from "./actions";

export const fieldClass =
  "h-10 w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-tint";

/** "New template" in the page header: a small dialog for the name and where to start, then the editor opens. */
export function NewTemplateButton({ templates, projects }: { templates: TemplateOption[]; projects: Array<{ uuid: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
        New template
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md p-5">
          {/* Mounted only while open, so every opening starts with an empty form. */}
          {open && <NewTemplateForm templates={templates} projects={projects} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewTemplateForm({ templates, projects }: { templates: TemplateOption[]; projects: Array<{ uuid: string; name: string }> }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  // "blank", "template:<id>" or "project:<id>".
  const [source, setSource] = useState("blank");
  const [includeTasks, setIncludeTasks] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    const [kind, uuid] = source.split(":");
    const from = kind === "template" ? ({ kind, uuid } as const) : kind === "project" ? ({ kind, uuid, includeTasks } as const) : ({ kind: "blank" } as const);
    startTransition(async () => {
      const result = await safe(createTemplateAction)({ name, description, from });
      if (result.ok) router.push(`/templates/${result.uuid}`);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit}>
      <DialogTitle>New template</DialogTitle>
      <input
        autoFocus
        value={name}
        maxLength={MAX_TEMPLATE_NAME_LENGTH}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        aria-label="Template name"
        placeholder="Client onboarding, Sprint, Product launch…"
        className={cn(fieldClass, "mt-3")}
      />
      <input
        value={description}
        maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
        onChange={(event) => setDescription(event.target.value)}
        aria-label="What it is for (optional)"
        placeholder="What it is for (optional)"
        className={cn(fieldClass, "mt-2")}
      />
      <label className="mt-3 flex flex-col gap-1.5 text-[13px] text-fg-2">
        Start from
        <select
          value={source}
          onChange={(event) => setSource(event.target.value)}
          className="h-9 rounded-control border border-line bg-s1 px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-accent"
        >
          <option value="blank">An empty template</option>
          <optgroup label="A copy of a template">
            {templates.map((t) => (
              <option key={t.uuid} value={`template:${t.uuid}`}>
                {t.name}
              </option>
            ))}
          </optgroup>
          {projects.length > 0 && (
            <optgroup label="A project's current setup">
              {projects.map((p) => (
                <option key={p.uuid} value={`project:${p.uuid}`}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {source.startsWith("project:") && (
        <label className="mt-2 flex items-center gap-2 text-[13px] text-fg">
          <input type="checkbox" checked={includeTasks} onChange={(event) => setIncludeTasks(event.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Include its open tasks
        </label>
      )}
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
        {error}
      </p>
      <div className="mt-2 flex justify-end gap-2">
        <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
        <Button variant="primary" type="submit" disabled={pending || name.trim() === ""}>
          {pending ? "Creating…" : "Create and edit"}
        </Button>
      </div>
    </form>
  );
}
