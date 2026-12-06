import Link from "next/link";
import { Columns3, List } from "lucide-react";
import { AvatarStack } from "@/components/ui/avatar";
import { ProjectIcon } from "@/components/ui/project-icon";
import type { WorkspaceRole } from "@/lib/roles";
import { InviteButton } from "@/features/members/invite-dialog";
import { ShowSidebarButton } from "@/features/shell/sidebar-toggle";
import { FavoriteButton } from "./favorite-button";
import { ActiveFilters, OverdueChip, ViewControls, type ControlStatus } from "./view-controls";

/** The two-row header of a project page: identity and people on top, view tabs below. */
export function ProjectHeader({
  project,
  isFavorite,
  members,
  view = "list",
  overdueCount = 0,
  inviteRoles = [],
  statuses,
}: {
  project: { uuid: string; name: string };
  isFavorite: boolean;
  members: Array<{ id: string; name: string }>;
  /** Which view is open: List is the default and has no query, Board is `?view=board`. */
  view?: "list" | "board";
  overdueCount?: number;
  /** The roles the signed-in member may invite with; empty hides the Invite button. */
  inviteRoles?: WorkspaceRole[];
  /** The project's statuses, for the Filter menu. */
  statuses: ControlStatus[];
}) {
  const people = members.map((m) => ({ id: m.id, name: m.name }));
  return (
    <header className="flex-none border-b border-line px-8 @max-[600px]:px-5">
      <div className="flex items-center gap-3 pt-6">
        <ShowSidebarButton className="-ml-2" />
        <ProjectIcon id={project.uuid} name={project.name} size={28} />
        <h1 className="min-w-0 truncate text-xl font-medium text-fg">{project.name}</h1>
        <FavoriteButton uuid={project.uuid} isFavorite={isFavorite} />
        {overdueCount > 0 && <OverdueChip count={overdueCount} />}
        <div className="ml-auto flex items-center gap-3">
          <AvatarStack people={members} />
          {inviteRoles.length > 0 && <InviteButton roles={inviteRoles} iconOnly />}
        </div>
      </div>
      <div className="mt-3 flex items-end justify-between gap-4">
        <nav aria-label="Views" className="flex gap-5">
          <ViewTab href={`/projects/${project.uuid}`} active={view === "list"} icon={<List size={16} strokeWidth={1.75} aria-hidden="true" />}>
            List
          </ViewTab>
          <ViewTab
            href={`/projects/${project.uuid}?view=board`}
            active={view === "board"}
            icon={<Columns3 size={16} strokeWidth={1.75} aria-hidden="true" />}
          >
            Board
          </ViewTab>
        </nav>
        <ViewControls view={view} people={people} statuses={statuses} />
      </div>
      <ActiveFilters people={people} statuses={statuses} />
    </header>
  );
}

function ViewTab({ href, active, icon, children }: { href: string; active: boolean; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`-mb-px flex h-[42px] items-center gap-1.5 border-b-2 text-sm transition-colors ${
        active ? "border-accent font-medium text-fg" : "border-transparent text-fg-2 hover:text-fg"
      }`}
    >
      {icon}
      {children}
    </Link>
  );
}
