"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { normalizeProjectKey, suggestProjectKey } from "@/lib/project-key";
import { safe } from "@/lib/safe-action";
import { useCloseWhenArrived } from "@/lib/use-close-when-arrived";
import { useToast } from "@/features/shell/toast";
import { duplicateProjectAction, saveTemplateAction } from "./actions";

/** Duplicate this project, or (Owners and Admins) save its setup as a template, on the project settings page. */
export function ProjectCopySection({
  projectUuid,
  name,
  takenKeys,
  canSaveTemplate,
}: {
  projectUuid: string;
  name: string;
  takenKeys: string[];
  canSaveTemplate: boolean;
}) {
  const [dialog, setDialog] = useState<"duplicate" | "template" | null>(null);
  return (
    <section aria-labelledby="project-copy" className="mt-8 max-w-2xl border-t border-line pt-5">
      <h2 id="project-copy" className="m-0 text-[13px] font-medium text-fg">
        Copy this project
      </h2>
      <p className="mb-3 mt-1 text-[13px] text-fg-3">
        Start a new project with the same statuses and sections{canSaveTemplate ? ", or keep this setup as a template for everyone in the Workspace" : ""}. People, comments and history are never copied.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setDialog("duplicate")}>
          Duplicate project
        </Button>
        {canSaveTemplate && (
          <Button variant="secondary" onClick={() => setDialog("template")}>
            Save as template
          </Button>
        )}
      </div>
      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-w-md">
          {dialog === "duplicate" && <DuplicateForm projectUuid={projectUuid} name={name} takenKeys={takenKeys} onDone={() => setDialog(null)} />}
          {dialog === "template" && <TemplateForm projectUuid={projectUuid} name={name} onDone={() => setDialog(null)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function IncludeTasks({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 text-[13px] text-fg-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
      <span>
        Include open tasks and subtasks
        <span className="block text-fg-3">Done and canceled tasks are left out. Due dates keep their spacing from the earliest one.</span>
      </span>
    </label>
  );
}

function DuplicateForm({ projectUuid, name: source, takenKeys, onDone }: { projectUuid: string; name: string; takenKeys: string[]; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(`${source} copy`.slice(0, 80));
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const [includeTasks, setIncludeTasks] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const arrival = useCloseWhenArrived(onDone);
  const key = typedKey ?? suggestProjectKey(name, takenKeys);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || arrival.arriving) return;
    startTransition(async () => {
      const result = await safe(duplicateProjectAction)({ projectUuid, name, key, includeTasks });
      if (!result.ok) return setError(result.error);
      arrival.go(`/projects/${result.uuid}`, router.push);
    });
  }

  return (
    <form onSubmit={submit}>
      <div className="flex flex-col gap-4 px-6 pt-6">
        <DialogTitle className="text-base">Duplicate project</DialogTitle>
        <TextField label="Name" value={name} autoFocus maxLength={80} autoComplete="off" onChange={(e) => { setName(e.target.value); setError(null); }} />
        <TextField
          label="Key"
          value={key}
          maxLength={10}
          autoComplete="off"
          autoCapitalize="characters"
          className="w-28"
          onChange={(e) => { setTypedKey(normalizeProjectKey(e.target.value)); setError(null); }}
        />
        <IncludeTasks checked={includeTasks} onChange={setIncludeTasks} />
        <p role="status" className="min-h-4 text-xs text-danger-text">{error}</p>
      </div>
      <div className="mt-2 flex justify-end gap-2 border-t border-line px-6 py-4">
        <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={pending || arrival.arriving || !name.trim() || key.length < 2}>{pending || arrival.arriving ? "Duplicating…" : "Duplicate"}</Button>
      </div>
    </form>
  );
}

function TemplateForm({ projectUuid, name: source, onDone }: { projectUuid: string; name: string; onDone: () => void }) {
  const router = useRouter();
  const showToast = useToast();
  const [name, setName] = useState(source);
  const [includeTasks, setIncludeTasks] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    startTransition(async () => {
      const result = await safe(saveTemplateAction)(projectUuid, name, includeTasks);
      if (!result.ok) return setError(result.error);
      onDone();
      showToast({ message: `Saved “${name.trim()}” as a template`, actionLabel: "Open", onAction: () => router.push(`/templates/${result.uuid}`) });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit}>
      <div className="flex flex-col gap-4 px-6 pt-6">
        <DialogTitle className="text-base">Save as template</DialogTitle>
        <DialogDescription>Everyone in the Workspace can start a project from it. Later changes to this project do not change the template.</DialogDescription>
        <TextField label="Template name" value={name} autoFocus maxLength={80} autoComplete="off" onChange={(e) => { setName(e.target.value); setError(null); }} />
        <IncludeTasks checked={includeTasks} onChange={setIncludeTasks} />
        <p role="status" className="min-h-4 text-xs text-danger-text">{error}</p>
      </div>
      <div className="mt-2 flex justify-end gap-2 border-t border-line px-6 py-4">
        <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={pending || !name.trim()}>Save template</Button>
      </div>
    </form>
  );
}
