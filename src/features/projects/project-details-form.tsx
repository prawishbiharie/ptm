"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextAreaField, TextField } from "@/components/ui/input";
import { normalizeProjectKey } from "@/lib/project-key";
import { MAX_PROJECT_DESCRIPTION_LENGTH, MAX_PROJECT_NAME_LENGTH, tidyDescription } from "@/lib/project-settings";
import { updateProjectDetailsAction } from "./settings-actions";
import { safe } from "@/lib/safe-action";

/** The project's name, key and description on its settings page. */
export function ProjectDetailsForm({
  projectUuid,
  name,
  projectKey,
  description,
  oldKeys,
  canEdit,
}: {
  projectUuid: string;
  name: string;
  projectKey: string;
  description: string;
  oldKeys: string[];
  canEdit: boolean;
}) {
  const [nameValue, setNameValue] = useState(name);
  const [keyValue, setKeyValue] = useState(projectKey);
  const [descriptionValue, setDescriptionValue] = useState(description);
  // What the server has now, so "Save" only lights up for a real change.
  const [stored, setStored] = useState({ name, key: projectKey, description });
  const [error, setError] = useState<{ field: "name" | "key" | "description"; message: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const tidyName = nameValue.trim().replace(/\s+/g, " ");
  const unchanged = tidyName === stored.name && keyValue === stored.key && (tidyDescription(descriptionValue) ?? "") === stored.description;

  function edited() {
    setError(null);
    setSaved(false);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await safe(updateProjectDetailsAction)(projectUuid, { name: nameValue, key: keyValue, description: descriptionValue });
      if (result.ok) {
        setNameValue(result.name);
        setKeyValue(result.key);
        setDescriptionValue(result.description);
        setStored({ name: result.name, key: result.key, description: result.description });
        setSaved(true);
      } else {
        // An error about the key or the description belongs under that field; everything else under the name.
        setError({ field: /key/i.test(result.error) ? "key" : /characters or fewer/i.test(result.error) && !/^Use 80/.test(result.error) ? "description" : "name", message: result.error });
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
          edited();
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
          edited();
        }}
      />
      <TextAreaField
        label="Description"
        value={descriptionValue}
        maxLength={MAX_PROJECT_DESCRIPTION_LENGTH}
        rows={4}
        disabled={!canEdit}
        placeholder="What this project is for"
        hint="Shown under the project name and in the All projects list."
        error={error?.field === "description" ? error.message : undefined}
        onChange={(event) => {
          setDescriptionValue(event.target.value);
          edited();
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
