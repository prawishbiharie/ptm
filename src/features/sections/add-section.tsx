"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { MAX_SECTION_NAME_LENGTH } from "@/lib/sections";
import { createSectionAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** "Add section" at the end of the List: a quiet button that turns into a name field. Enter adds, Escape cancels. */
export function AddSection({ projectUuid }: { projectUuid: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function add() {
    if (name.trim() === "") return;
    startTransition(async () => {
      const result = await safe(createSectionAction)(projectUuid, name);
      if (result.ok) {
        setName("");
        setError(null);
        setOpen(false);
      } else setError(result.error);
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-control px-2 text-[13px] text-fg-2 hover:bg-hover hover:text-fg max-md:h-11"
      >
        <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
        Add section
      </button>
    );
  }
  return (
    <div className="px-2">
      <input
        autoFocus
        value={name}
        maxLength={MAX_SECTION_NAME_LENGTH}
        disabled={pending}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add();
          } else if (event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
            setName("");
            setError(null);
          }
        }}
        onBlur={() => {
          if (name.trim() === "" && !pending) setOpen(false);
        }}
        placeholder="Section name"
        aria-label="Section name"
        className="h-9 w-64 max-w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none placeholder:text-fg-3 focus:border-accent"
      />
      <p role="status" className="mt-1 min-h-4 text-xs text-danger-text">
        {error}
      </p>
    </div>
  );
}
