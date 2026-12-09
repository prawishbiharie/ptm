"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { updateNameAction } from "./actions";
import { safe } from "@/lib/safe-action";

const MAX_NAME_LENGTH = 80;

/** The person's name (editable). The email has its own section next to it (email-section.tsx). */
export function ProfileForm({ name }: { name: string }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const unchanged = value.trim().replace(/\s+/g, " ") === name;

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setSaved(false);
    startTransition(async () => {
      const result = await safe(updateNameAction)(value);
      if (result.ok) {
        setValue(result.name);
        setSaved(true);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form onSubmit={save} className="flex max-w-md flex-col gap-4">
      <TextField
        label="Name"
        value={value}
        maxLength={MAX_NAME_LENGTH}
        autoComplete="name"
        error={error}
        hint="Shown to the people in your Workspaces: on tasks, comments and the Members page."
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
