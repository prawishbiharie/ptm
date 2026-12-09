"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { normalizeProjectKey } from "@/lib/project-key";
import { MAX_PROJECT_NAME_LENGTH } from "@/lib/project-settings";
import { updateProjectDetailsAction } from "./settings-actions";
import { safe } from "@/lib/safe-action";

/** The project's name and key on its settings page. */
export function ProjectDetailsForm({
  projectUuid,
  name,
  projectKey,
  oldKeys,
  canEdit,
}: {
  projectUuid: string;
  name: string;
  projectKey: string;
  oldKeys: string[];
  canEdit: boolean;
}) {
  const [nameValue, setNameValue] = useState(name);
  const [keyValue, setKeyValue] = useState(projectKey);
  const [error, setError] = useState<{ field: "name" | "key"; message: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const tidyName = nameValue.trim().replace(/\s+/g, " ");
  const unchanged = tidyName === name && keyValue === projectKey;

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await safe(updateProjectDetailsAction)(projectUuid, { name: nameValue, key: keyValue });
      if (result.ok) {
        setNameValue(result.name);
        setKeyValue(result.key);
        setSaved(true);
      } else {
        // An error about the key belongs under the key; everything else under the name.
        setError({ field: /key/i.test(result.error) ? "key" : "name", message: result.error });
      }
    });
  }

  return (
    <form onSubmit={save} className="flex max-w-md flex-col gap-4">
      <TextField
        label="Name"
        value={nameValue}
        maxLength={MAX_PROJECT_NAME_LENGTH}
        autoComplete="off"
        disabled={!canEdit}
        error={error?.field === "name" ? error.message : undefined}
        onChange={(event) => {
          setNameValue(event.target.value);
          setError(null);
          setSaved(false);
        }}
      />
      <TextField
        label="Key"
        value={keyValue}
        maxLength={10}
        autoComplete="off"
        spellCheck={false}
        disabled={!canEdit}
        className="[&_input]:font-mono [&_input]:uppercase"
        error={error?.field === "key" ? error.message : undefined}
        hint={`Tasks read ${keyValue || "KEY"}-12. After a change the old key still finds its tasks in search, and no other project in this Workspace can use it.${oldKeys.length > 0 ? ` Old keys: ${oldKeys.join(", ")}.` : ""}`}
        onChange={(event) => {
          setKeyValue(normalizeProjectKey(event.target.value));
          setError(null);
          setSaved(false);
        }}
      />
      {canEdit ? (
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" disabled={pending || unchanged || !tidyName || keyValue.length < 2}>
            Save
          </Button>
          <p role="status" className="text-xs text-success-text">
            {saved ? "Saved." : ""}
          </p>
        </div>
      ) : (
        <p className="text-xs text-fg-3">Only people who can edit this project can change this.</p>
      )}
    </form>
  );
}
