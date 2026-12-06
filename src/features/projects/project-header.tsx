import { AvatarStack } from "@/components/ui/avatar";
import { ProjectIcon } from "@/components/ui/project-icon";
import { ShowSidebarButton } from "@/features/shell/sidebar-toggle";
import { FavoriteButton } from "./favorite-button";

/** The two-row header of a project page: identity and people on top, view tabs below. */
export function ProjectHeader({
  project,
  isFavorite,
  members,
}: {
  project: { uuid: string; name: string };
  isFavorite: boolean;
  members: Array<{ id: string; name: string }>;
}) {
  return (
    <header className="flex-none border-b border-line px-8 @max-[600px]:px-5">
      <div className="flex items-center gap-3 pt-6">
        <ShowSidebarButton className="-ml-2" />
        <ProjectIcon id={project.uuid} name={project.name} size={28} />
        <h1 className="min-w-0 truncate text-xl font-medium text-fg">{project.name}</h1>
        <FavoriteButton uuid={project.uuid} isFavorite={isFavorite} />
        <div className="ml-auto">
          <AvatarStack people={members} />
        </div>
      </div>
      <nav aria-label="Views" className="mt-3 flex gap-5">
        <span
          aria-current="page"
          className="-mb-px flex h-[42px] items-center border-b-2 border-accent text-sm font-medium text-fg"
        >
          List
        </span>
      </nav>
    </header>
  );
}
