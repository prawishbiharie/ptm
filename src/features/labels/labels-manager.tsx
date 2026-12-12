"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Tag } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { LabelChip } from "@/components/ui/label-chip";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import type { Tone } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { MAX_LABEL_NAME_LENGTH, labelColors } from "@/lib/labels";
import type { LabelWithUsage } from "@/server/labels/labels";
import { addLabelAction, deleteLabelAction, updateLabelAction } from "./actions";
import { safe } from "@/lib/safe-action";

const colorNames: Record<Tone, string> = { accent: "Blue", success: "Green", warning: "Amber", danger: "Red", neutral: "Gray" };

const inputClass =
  "h-10 w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-tint";

/** The color choice: one radio per color, each shown as the chip the label will look like. */
function ColorChoice({ value, onChange, name }: { value: Tone; onChange: (color: Tone) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
      {labelColors.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={colorNames[color]}
          onClick={() => onChange(color)}
          className={cn(
            "touch-target rounded-full p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-accent-tint",
            value === color ? "ring-2 ring-accent" : "ring-1 ring-transparent hover:ring-line-strong",
          )}
        >
          <LabelChip label={{ name: name.trim() || colorNames[color], color }} className="h-6 max-w-[7rem]" />
        </button>
      ))}
    </div>
  );
}

function AddLabel({ nextColor, canEdit, existingNames }: { nextColor: Tone; canEdit: boolean; existingNames: string[] }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<Tone | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!canEdit) return null;

  function submit() {
    // Names are unique ignoring case, and adding one that exists would only hand that label back. Say so instead of clearing the box.
    const taken = existingNames.find((existing) => existing.toLowerCase() === name.trim().toLowerCase());
    if (taken) {
      setError(`A label named “${taken}” already exists.`);
      return;
    }
    startTransition(async () => {
      const result = await safe(addLabelAction)(name, color);
      if (result.ok) {
        setName("");
        setColor(null);
        setError(null);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form
      className="mb-6 rounded-card border border-line bg-s1 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor="new-label" className="text-[13px] font-medium text-fg">
        New label
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="new-label"
          value={name}
          maxLength={MAX_LABEL_NAME_LENGTH}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          placeholder="Bug, Design, Customer…"
          className={inputClass}
        />
        <Button variant="primary" size="lg" type="submit" disabled={pending || name.trim() === ""}>
          Add label
        </Button>
      </div>
      <div className="mt-3">
        <ColorChoice value={color ?? nextColor} onChange={setColor} name={name} />
      </div>
      <p role="status" className="mt-1.5 min-h-4 text-xs text-danger-text">
        {error}
      </p>
    </form>
  );
}

function LabelRow({ label, canEdit }: { label: LabelWithUsage; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState<Tone>(label.color);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await safe(updateLabelAction)(label.uuid, name, color);
      if (result.ok) setEditing(false);
      else setError(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      await safe(deleteLabelAction)(label.uuid);
      setConfirmingDelete(false);
    });
  }

  const count = `${label.taskCount} ${label.taskCount === 1 ? "task" : "tasks"}`;

  return (
    <li className="flex items-center gap-3 border-b border-line px-1 py-2.5 last:border-b-0">
      <LabelChip label={label} className="h-6 max-w-[16rem] text-[13px]" />
      <span className="ml-auto text-[13px] text-fg-2">{count}</span>
      {canEdit && (
        <>
          <Menu>
            <MenuTrigger render={<IconButton label={`Actions for label ${label.name}`} />}>
              <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onClick={() => {
                  setName(label.name);
                  setColor(label.color);
                  setError(null);
                  setEditing(true);
                }}
              >
                Edit label
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onClick={() => setConfirmingDelete(true)}>
                Delete label
              </MenuItem>
            </MenuContent>
          </Menu>

          <Dialog open={editing} onOpenChange={setEditing}>
            <DialogContent className="max-w-sm p-5">
              <DialogTitle>Edit label</DialogTitle>
              <form
                className="mt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  save();
                }}
              >
                <input
                  autoFocus
                  value={name}
                  maxLength={MAX_LABEL_NAME_LENGTH}
                  onChange={(event) => setName(event.target.value)}
                  aria-label="Label name"
                  className={inputClass}
                />
                <div className="mt-3">
                  <ColorChoice value={color} onChange={setColor} name={name} />
                </div>
                <p role="status" className="mt-1.5 min-h-4 text-xs text-danger-text">
                  {error}
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
                  <Button variant="primary" type="submit" disabled={pending || name.trim() === ""}>
                    Save
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
            <DialogContent className="max-w-sm p-5">
              <DialogTitle>Delete this label?</DialogTitle>
              <DialogDescription className="mt-1.5">
                “{label.name}” will be deleted
                {label.taskCount > 0 ? ` and removed from ${count}` : ""}. This cannot be undone.
              </DialogDescription>
              <div className="mt-5 flex justify-end gap-2">
                <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
                <Button variant="danger" onClick={remove} disabled={pending}>
                  Delete label
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </li>
  );
}

/** The Labels page body: add a label, then every label with how many tasks use it. Guests only read (v2). */
export function LabelsManager({ labels, canEdit }: { labels: LabelWithUsage[]; canEdit: boolean }) {
  return (
    <div className="max-w-2xl">
      <AddLabel nextColor={labelColors[labels.length % labelColors.length]} canEdit={canEdit} existingNames={labels.map((l) => l.name)} />
      {labels.length === 0 ? (
        <EmptyState icon={<Tag size={20} strokeWidth={1.75} aria-hidden="true" />} title="No labels yet" description="Labels group tasks across every project. Add one above, or type @name when you add a task." />
      ) : (
        <ul>
          {labels.map((label) => (
            <LabelRow key={label.uuid} label={label} canEdit={canEdit} />
          ))}
        </ul>
      )}
    </div>
  );
}
