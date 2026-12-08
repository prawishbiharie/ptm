"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Plus, Settings, Tag, Trash2, Users } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { switchWorkspaceAction } from "./actions";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";

type WorkspaceOption = { uuid: string; name: string };

function WorkspaceTile({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }}
      className="inline-flex flex-none items-center justify-center rounded-md bg-accent font-semibold text-accent-fg"
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** The Workspace switcher in the sidebar header. `canEdit` adds the Workspace settings entry. */
export function WorkspaceMenu({ current, all, canEdit }: { current: WorkspaceOption; all: WorkspaceOption[]; canEdit: boolean }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label="Workspace menu"
          className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-control px-2 text-left text-sm font-medium text-fg hover:bg-hover"
        >
          <WorkspaceTile name={current.name} />
          <span className="min-w-0 flex-1 truncate">{current.name}</span>
          <ChevronsUpDown size={14} strokeWidth={1.75} className="flex-none text-fg-3" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent className="w-60">
          <MenuLabel>Switch Workspace</MenuLabel>
          {all.map((workspace) => (
            <MenuItem key={workspace.uuid} onClick={() => switchWorkspaceAction(workspace.uuid)}>
              <WorkspaceTile name={workspace.name} size={20} />
              <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
              {workspace.uuid === current.uuid && <Check size={14} strokeWidth={2} className="text-accent" aria-hidden="true" />}
            </MenuItem>
          ))}
          <MenuItem onClick={() => setCreating(true)}>
            <span aria-hidden="true" className="flex size-5 flex-none items-center justify-center rounded-md border border-dashed border-line-strong text-fg-3">
              <Plus size={12} strokeWidth={2} />
            </span>
            Create Workspace
          </MenuItem>
          <MenuSeparator />
          {canEdit && (
            <MenuItem onClick={() => router.push("/settings")}>
              <Settings size={16} strokeWidth={1.75} aria-hidden="true" />
              Workspace settings
            </MenuItem>
          )}
          <MenuItem onClick={() => router.push("/members")}>
            <Users size={16} strokeWidth={1.75} aria-hidden="true" />
            Members
          </MenuItem>
          <MenuItem onClick={() => router.push("/labels")}>
            <Tag size={16} strokeWidth={1.75} aria-hidden="true" />
            Labels
          </MenuItem>
          <MenuItem onClick={() => router.push("/trash")}>
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            Trash
          </MenuItem>
        </MenuContent>
      </Menu>
      <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
