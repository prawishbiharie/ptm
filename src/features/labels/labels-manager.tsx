"use client";

import { useState, useTransition } from "react";
import { ChevronDown, MoreHorizontal, Pipette, Plus, Tag } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { LabelChip } from "@/components/ui/label-chip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { MAX_LABEL_NAME_LENGTH, isHexColor, labelColorName, labelPresets, parseLabelColor, type LabelColor } from "@/lib/labels";
import type { LabelWithUsage } from "@/server/labels/labels";
import { addLabelAction, deleteLabelAction, updateLabelAction } from "./actions";
import { safe } from "@/lib/safe-action";

const inputClass =
  "h-10 w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-tint";

/** A round swatch: the color's tint with a solid dot in its text color, so colors are easy to tell apart at a glance. */
function Swatch({ color, className }: { color: LabelColor; className?: string }) {
  return (
    <LabelChip label={{ name: "", color }} className={cn("size-6 justify-center px-0", className)}>
      <span aria-hidden="true" className="size-2.5 rounded-full bg-current" />
    </LabelChip>
  );
}

/**
 * The color choice: a dropdown showing the current color. It opens a grid of the preset swatches and a "Custom color" row that
 * opens the browser's color picker for any color. A preview shows the label as it will look.
 */
function ColorChoice({ value, onChange, name }: { value: LabelColor; onChange: (color: LabelColor) => void; name: string }) {
  const [open, setOpen] = useState(false);
  const custom = !labelPresets.some((p) => p.value === value);
  return (
    <div className="flex items-center gap-3">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={`Color: ${labelColorName(value)}`}
          className="flex h-9 flex-none items-center gap-2 rounded-control border border-line-strong px-2.5 text-[13px] text-fg outline-none hover:bg-hover focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent-tint"
        >
          <Swatch color={value} className="size-5" />
          {labelColorName(value)}
          <ChevronDown size={14} strokeWidth={1.75} className="text-fg-3" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent className="w-[17.5rem] p-3">
          <div role="radiogroup" aria-label="Color" className="grid grid-cols-8 gap-1">
            {labelPresets.map((preset) => (
              <button
                key={preset.value}
                type="button"
                role="radio"
                aria-checked={value === preset.value}
                aria-label={preset.name}
                title={preset.name}
                onClick={() => {
                  onChange(preset.value);
                  setOpen(false);
                }}
                className={cn(
                  "touch-target flex items-center justify-center rounded-full p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-accent-tint",
                  value === preset.value ? "ring-2 ring-accent" : "ring-1 ring-transparent hover:ring-line-strong",
                )}
              >
                <Swatch color={preset.value} />
              </button>
            ))}
          </div>
          <label
            className={cn(
              "relative mt-3 flex cursor-pointer items-center gap-2 rounded-control border border-line px-2 py-1.5 text-[13px] text-fg-2 hover:bg-hover focus-within:ring-[3px] focus-within:ring-accent-tint",
              custom && "border-accent text-fg",
            )}
          >
            {custom ? (
              <Swatch color={value} className="size-5" />
            ) : (
              <span className="inline-flex size-5 items-center justify-center rounded-full border border-dashed border-line-strong">
                <Pipette size={11} strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            Custom color…
            <input
              type="color"
              aria-label="Custom color"
              value={isHexColor(value) ? value : "#6366f1"}
              onChange={(event) => onChange(parseLabelColor(event.target.value))}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </PopoverContent>
      </Popover>
      <LabelChip label={{ name: name.trim() || "Label name", color: value }} className="h-6 max-w-[14rem] text-[13px]" />
    </div>
  );
}

/** The "New label" button for the page header: opens a dialog with the name and the color choice. */
export function NewLabelButton({ nextColor, existingNames }: { nextColor: LabelColor; existingNames: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
        New label
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md p-5">
          {/* Mounted only while open, so every opening starts with an empty form. */}
          {open && <NewLabelForm nextColor={nextColor} existingNames={existingNames} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewLabelForm({ nextColor, existingNames, onDone }: { nextColor: LabelColor; existingNames: string[]; onDone: () => void }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<LabelColor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    // Names are unique ignoring case, and adding one that exists would only hand that label back. Say so instead of closing.
    const taken = existingNames.find((existing) => existing.toLowerCase() === name.trim().toLowerCase());
    if (taken) {
      setError(`A label named “${taken}” already exists.`);
      return;
    }
    startTransition(async () => {
      const result = await safe(addLabelAction)(name, color);
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogTitle>New label</DialogTitle>
      <input
        autoFocus
        value={name}
        maxLength={MAX_LABEL_NAME_LENGTH}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        aria-label="Label name"
        placeholder="Bug, Design, Customer…"
        className={cn(inputClass, "mt-3")}
      />
      <div className="mt-3">
        <ColorChoice value={color ?? nextColor} onChange={setColor} name={name} />
      </div>
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
        {error}
      </p>
      <div className="mt-2 flex justify-end gap-2">
        <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
        <Button variant="primary" type="submit" disabled={pending || name.trim() === ""}>
          {pending ? "Adding…" : "Add label"}
        </Button>
      </div>
    </form>
  );
}

function LabelRow({ label, canEdit }: { label: LabelWithUsage; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState<LabelColor>(label.color);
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
            <DialogContent className="max-w-md p-5">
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

/** The Labels page body: every label with how many tasks use it (adding is the header's "New label"). Guests only read (v2). */
export function LabelsManager({ labels, canEdit }: { labels: LabelWithUsage[]; canEdit: boolean }) {
  return (
    <div>
      {labels.length === 0 ? (
        <EmptyState
          icon={<Tag size={20} strokeWidth={1.75} aria-hidden="true" />}
          title="No labels yet"
          description={canEdit ? "Labels group tasks across every project. Use New label, or type @name when you add a task." : "Labels group tasks across every project."}
        />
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
