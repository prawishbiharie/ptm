import Link from "next/link";
import { Flag, Settings } from "lucide-react";
import { AvatarStack } from "@/components/ui/avatar";
import { ProjectIcon } from "@/components/ui/project-icon";
import type { LabelSummary } from "@/lib/labels";
import type { PhaseSummary } from "@/lib/phases";
import type { SectionSummary } from "@/lib/sections";
import type { WorkspaceRole } from "@/lib/roles";
import { InviteButton } from "@/features/members/invite-dialog";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { FavoriteButton } from "./favorite-button";
import { ActiveFilters, OverdueChip, ViewControls, ViewTabs, type ControlStatus } from "./view-controls";

/** The two-row header of a project page: identity and people on top, view tabs below. */
export function ProjectHeader({
  project,
  isFavorite,
  members,
  view = "list",
  overdueCount = 0,
  inviteRoles = [],
  canEditProject = false,
  statuses,
  labels,
  sections,
  phases,
}: {
  project: { uuid: string; name: string; description?: string | null };
  isFavorite: boolean;
  members: Array<{ id: string; name: string }>;
  /** Which view is open (`?view=list` or `?view=board`; with neither, the member's saved one). */
  view?: "list" | "board";
  overdueCount?: number;
  /** The roles the signed-in member may invite with; empty hides the Invite button. */
  inviteRoles?: WorkspaceRole[];
  /** Shows the link to the project's settings (everyone but Guests). */
  canEditProject?: boolean;
  /** The project's statuses, for the Filter menu. */
  statuses: ControlStatus[];
  /** The Workspace's labels, for the Filter menu. */
  labels: LabelSummary[];
  /** The project's sections, for the Filter menu. */
  sections: SectionSummary[];
  /** The project's phases, for the Filter and Group by menus. */
  phases: PhaseSummary[];
}) {
  const people = members.map((m) => ({ id: m.id, name: m.name }));
  return (
    <header className="flex-none border-b border-line px-8 @max-[600px]:px-5">
      <div className="flex items-center gap-3 pt-6 @max-[600px]:gap-2">
        <SidebarToggle className="-ml-2" />
        <ProjectIcon id={project.uuid} name={project.name} size={28} />
        <h1 className="min-w-0 truncate text-xl font-medium text-fg">{project.name}</h1>
        <FavoriteButton uuid={project.uuid} isFavorite={isFavorite} />
        {/* On a narrow screen the chip moves to the row of tabs below, so the project name keeps its room. */}
        {overdueCount > 0 && (
          <span className="flex-none @max-[600px]:hidden">
            <OverdueChip count={overdueCount} />
          </span>
        )}
        <div className="ml-auto flex items-center gap-3 @max-[600px]:gap-1">
          <span className="@max-[600px]:hidden">
            <AvatarStack people={members} />
          </span>
          {inviteRoles.length > 0 && <InviteButton roles={inviteRoles} iconOnly />}
          <Link
            href={`/projects/${project.uuid}/phases`}
            aria-label="Phases"
            title={phases.length > 0 ? "Phases" : "Add phases to split this project into stages"}
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-lg px-2 text-[13px] text-fg-3 transition-colors hover:bg-hover hover:text-fg"
          >
            <Flag size={15} strokeWidth={1.75} aria-hidden="true" />
            {phases.length > 0 && <span className="@max-[600px]:hidden">Phases</span>}
          </Link>
          {canEditProject && (
            <Link
              href={`/projects/${project.uuid}/settings`}
              aria-label="Project settings"
              title="Project settings"
              className="inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg"
            >
              <Settings size={17} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
      {project.description && (
        <p
          title={project.description}
          className="m-0 mt-1.5 line-clamp-2 max-w-3xl whitespace-pre-line pl-[calc(2rem+0.75rem)] text-[13px] text-fg-3 @max-[600px]:pl-0"
        >
          {project.description}
        </p>
      )}
      <div className="mt-3 flex items-end justify-between gap-4">
        <ViewTabs projectUuid={project.uuid} view={view} />
        {overdueCount > 0 && (
          <span className="mb-2 hidden flex-none self-center @max-[600px]:inline-flex">
            <OverdueChip count={overdueCount} />
          </span>
        )}
        <ViewControls view={view} people={people} statuses={statuses} labels={labels} sections={sections} phases={phases} />
      </div>
      <ActiveFilters people={people} statuses={statuses} labels={labels} sections={sections} phases={phases} />
    </header>
  );
}
