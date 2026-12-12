"use client";

import { createContext, useContext, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { TextAreaField, TextField } from "@/components/ui/input";
import { localToday } from "@/lib/dates";
import { useCloseWhenArrived } from "@/lib/use-close-when-arrived";
import { normalizeProjectKey, suggestProjectKey } from "@/lib/project-key";
import { MAX_PROJECT_DESCRIPTION_LENGTH } from "@/lib/project-settings";
import type { TemplateOption } from "@/server/projects/templates";
import { createProjectAction } from "./actions";
import { safe } from "@/lib/safe-action";

const NewProjectContext = createContext<{ open: () => void; openFromTemplate: (templateUuid: string) => void } | null>(null);

/** Opens the New project dialog from anywhere inside the app shell. */
export function useNewProject() {
  const context = useContext(NewProjectContext);
  if (!context) throw new Error("useNewProject must be used inside NewProjectProvider");
  return context;
}

/** Holds the New project dialog for the shell. `takenKeys` are the keys already used in the Workspace. */
export function NewProjectProvider({
  workspaceUuid,
  takenKeys,
  templates,
  children,
}: {
  workspaceUuid: string;
  takenKeys: string[];
  /** Saved project templates to start from. */
  templates: TemplateOption[];
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // The template the dialog opens with chosen (from a template's "Use template"), or none.
  const [startTemplate, setStartTemplate] = useState("");
  const value = useMemo(
    () => ({
      open: () => {
        setStartTemplate("");
        setIsOpen(true);
      },
      openFromTemplate: (templateUuid: string) => {
        setStartTemplate(templateUuid);
        setIsOpen(true);
      },
    }),
    [],
  );

  return (
    <NewProjectContext.Provider value={value}>
      {children}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md">
          {/* Mounted only while open, so every opening starts with an empty form. */}
          <NewProjectForm workspaceUuid={workspaceUuid} takenKeys={takenKeys} templates={templates} initialTemplate={startTemplate} onDone={() => setIsOpen(false)} />
        </DialogContent>
      </Dialog>
    </NewProjectContext.Provider>
  );
}

function NewProjectForm({
  workspaceUuid,
  takenKeys,
  templates,
  initialTemplate,
  onDone,
}: {
  workspaceUuid: string;
  takenKeys: string[];
  templates: TemplateOption[];
  initialTemplate: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  // Until the user types their own key, it follows the name.
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const [templateUuid, setTemplateUuid] = useState(templates.some((t) => t.uuid === initialTemplate) ? initialTemplate : "");
  // The day a template's dates count from (its first day); today unless chosen otherwise.
  const [startDate, setStartDate] = useState(() => localToday());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const arrival = useCloseWhenArrived(onDone);

  const key = typedKey ?? suggestProjectKey(name, takenKeys);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || arrival.arriving) return;
    startTransition(async () => {
      const result = await safe(createProjectAction)({ workspaceUuid, name, key, description, templateUuid: templateUuid || null, startDate: startDate || localToday() });
      if (!result.ok) return setError(result.error);
      // The shell (and this dialog) stays mounted across pages, so it has to close itself, once the new page is showing.
      arrival.go(`/projects/${result.uuid}`, router.push);
    });
  }

  return (
    <form onSubmit={submit}>
      <div className="flex flex-col gap-4 px-6 pt-6">
        <DialogTitle className="text-base">New project</DialogTitle>
        {templates.length > 0 && (
          <label className="flex flex-col gap-1.5 text-[13px] text-fg-2">
            Start from
            <select
              value={templateUuid}
              onChange={(event) => setTemplateUuid(event.target.value)}
              className="h-9 rounded-control border border-line bg-s1 px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-accent"
            >
              <option value="">Blank project</option>
              {templates.some((t) => !t.builtIn) && (
                <optgroup label="Your Workspace">
                  {templates.filter((t) => !t.builtIn).map((t) => (
                    <option key={t.uuid} value={t.uuid}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Standard">
                {templates.filter((t) => t.builtIn).map((t) => (
                  <option key={t.uuid} value={t.uuid}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            </select>
            {templateUuid && <span className="text-fg-3">Statuses, sections, phases and tasks are copied. Dates count from the start date below.</span>}
          </label>
        )}
        {templateUuid && (
          <label className="flex flex-col gap-1.5 text-[13px] text-fg-2">
            Start date
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="h-9 w-44 rounded-control border border-line bg-s1 px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
        )}
        <TextField
          label="Name"
          value={name}
          autoFocus
          maxLength={80}
          autoComplete="off"
          placeholder="Customer portal"
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
        <div className="flex items-start gap-4">
          <TextField
            label="Key"
            value={key}
            maxLength={10}
            autoComplete="off"
            autoCapitalize="characters"
            className="w-28 flex-none"
            onChange={(event) => {
              setTypedKey(normalizeProjectKey(event.target.value));
              setError(null);
            }}
          />
          <p className="mt-7 text-[13px] text-fg-3">
            Used in task keys, like <span className="font-mono">{key || "KEY"}-1</span>. You can change it later.
          </p>
        </div>
        <TextAreaField
          label="Description (optional)"
          value={description}
          maxLength={MAX_PROJECT_DESCRIPTION_LENGTH}
          placeholder="What this project is for"
          onChange={(event) => {
            setDescription(event.target.value);
            setError(null);
          }}
        />
        <p role="status" className="min-h-4 text-xs text-danger-text">
          {error}
        </p>
      </div>
      <div className="mt-2 flex justify-end gap-2 border-t border-line px-6 py-4">
        <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={pending || arrival.arriving || !name.trim() || key.length < 2}>
          {pending || arrival.arriving ? "Creating…" : "Create project"}
        </Button>
      </div>
    </form>
  );
}

/** A "+" icon button for the sidebar. */
export function NewProjectIconButton({ className }: { className?: string }) {
  const { open } = useNewProject();
  return (
    <button
      type="button"
      onClick={open}
      aria-label="New project"
      title="New project"
      className={className}
    >
      <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

/** A secondary "New project" button for page headers. */
export function NewProjectButton() {
  const { open } = useNewProject();
  return (
    <Button variant="secondary" onClick={open}>
      <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
      New project
    </Button>
  );
}
