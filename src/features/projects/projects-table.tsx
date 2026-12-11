"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { ProjectIcon } from "@/components/ui/project-icon";
import { EmptyState } from "@/components/ui/empty-state";
import { FavoriteButton } from "./favorite-button";

type Row = { uuid: string; name: string; key: string; description: string | null; isFavorite: boolean; openTasks: number };

/** The All projects table with a search box that filters by name, key or description. */
export function ProjectsTable({ projects }: { projects: Row[] }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const rows = needle ? projects.filter((p) => p.name.toLowerCase().includes(needle) || p.key.toLowerCase().includes(needle) || (p.description ?? "").toLowerCase().includes(needle)) : projects;

  return (
    <>
      <div className="relative mt-4 w-full max-w-md">
        <Search size={16} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search projects"
          aria-label="Search projects"
          className="h-10 w-full rounded-control border border-line-strong bg-transparent pl-9 pr-3 text-sm text-fg outline-none placeholder:text-fg-3 focus:border-accent focus:ring-[3px] focus:ring-accent-tint"
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No projects match" description={`Nothing found for "${query.trim()}".`} />
      ) : (
        <table className="mt-5 w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs font-normal text-fg-3">
              <th className="pb-3 font-normal">Project</th>
              <th className="w-28 pb-3 font-normal @max-[600px]:hidden">Key</th>
              <th className="w-36 pb-3 font-normal @max-[600px]:w-24">Open tasks</th>
              <th className="w-12 pb-3">
                <span className="sr-only">Favorite</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((project) => (
              <tr key={project.uuid} className="h-[52px] border-b border-line hover:bg-hover">
                <td className="min-w-0">
                  <Link href={`/projects/${project.uuid}`} className="touch-target flex items-center gap-3 font-medium text-fg">
                    <ProjectIcon id={project.uuid} name={project.name} size={24} />
                    <span className="min-w-0">
                      <span className="block truncate">{project.name}</span>
                      {project.description && <span className="block truncate text-xs font-normal text-fg-3">{project.description.split("\n")[0]}</span>}
                    </span>
                  </Link>
                </td>
                <td className="font-mono text-xs text-fg-3 @max-[600px]:hidden">{project.key}</td>
                <td className="text-fg-2">{project.openTasks === 0 ? "No open tasks" : `${project.openTasks} open`}</td>
                <td>
                  <FavoriteButton uuid={project.uuid} isFavorite={project.isFavorite} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
