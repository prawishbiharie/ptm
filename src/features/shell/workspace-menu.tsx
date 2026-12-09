"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Check, ChevronsUpDown, Plus, Settings, Tag, Trash2, Users } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { switchWorkspaceAction } from "./actions";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";
import { safe } from "@/lib/safe-action";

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
export function WorkspaceMenu({
  current,
  all,
  canEdit,
  recentlyDeleted = 0,
}: {
  current: WorkspaceOption;
  all: WorkspaceOption[];
  canEdit: boolean;
  /** How many Workspaces this person deleted in the last 30 days; the "Recently deleted" entry shows only when above zero. */
  recentlyDeleted?: number;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label="Workspace menu"
          title={current.name}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-control px-1.5 text-left text-sm font-medium text-fg hover:bg-hover"
        >
          <WorkspaceTile name={current.name} />
          <span className="min-w-0 flex-1 truncate">{current.name}</span>
          <ChevronsUpDown size={14} strokeWidth={1.75} className="flex-none text-fg-3" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent className="w-60">
          <MenuLabel>Switch Workspace</MenuLabel>
          {all.map((workspace) => (
            <MenuItem key={workspace.uuid} onClick={() => safe(switchWorkspaceAction)(workspace.uuid)}>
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
          {recentlyDeleted > 0 && (
            <MenuItem onClick={() => router.push("/recently-deleted")}>
              <ArchiveRestore size={16} strokeWidth={1.75} aria-hidden="true" />
              Recently deleted Workspaces
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
