"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { MAX_WORKSPACE_NAME_LENGTH } from "@/lib/roles";
import { renameWorkspaceAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** The Workspace name on the settings page: editable for Owners and Admins, plain text for everyone else. */
export function WorkspaceNameForm({ name, canEdit }: { name: string; canEdit: boolean }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!canEdit) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-fg">Workspace name</span>
        <p className="text-sm text-fg">{name}</p>
        <p className="text-xs text-fg-3">Only an Owner or Admin can change this.</p>
      </div>
    );
  }

  const unchanged = value.trim().replace(/\s+/g, " ") === name;

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setSaved(false);
    startTransition(async () => {
      const result = await safe(renameWorkspaceAction)(value);
      if (result.ok) {
        setValue(result.name);
        setSaved(true);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form onSubmit={save} className="flex max-w-md flex-col gap-3">
      <TextField
        label="Workspace name"
        value={value}
        maxLength={MAX_WORKSPACE_NAME_LENGTH}
        autoComplete="off"
        error={error}
        hint="Shown in the sidebar and to everyone you invite."
        onChange={(event) => {
          setValue(event.target.value);
          setError(undefined);
          setSaved(false);
        }}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending || unchanged || !value.trim()}>
          Save
        </Button>
        <p role="status" className="text-xs text-success-text">
          {saved ? "Saved." : ""}
        </p>
      </div>
    </form>
  );
}
