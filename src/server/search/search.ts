import "server-only";
import { and, asc, desc, eq, exists, ilike, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/server/db";
import { projectKeyAliases, projects, statuses, tasks } from "@/server/db/schema";
import type { StatusCategory } from "@/lib/task-fields";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

export type SearchTask = {
  uuid: string;
  /** Human key such as `GEN-4`. Display only. */
  key: string;
  title: string;
  category: StatusCategory;
  /** Key of the parent task when this is a subtask, such as `GEN-1`. */
  parentKey: string | null;
  project: { uuid: string; name: string };
};

export type SearchProject = { uuid: string; name: string; key: string };

export type SearchResults = { tasks: SearchTask[]; projects: SearchProject[] };

const MAX_TASKS = 8;
const MAX_PROJECTS = 5;

const parentTask = alias(tasks, "parent_task");

/** Makes `%`, `_` and `\` in what the user typed match themselves in a LIKE pattern. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/**
 * Searches the Workspace for the palette: tasks and subtasks by title or key (`WEB-42`), projects by name or key.
 * Only projects the member can see are searched, and only live tasks. Matches that
 * start with the text come first, then the most recently changed.
 */
export async function searchWorkspace(ws: WorkspaceContext, query: string): Promise<SearchResults> {
  const text = query.trim().slice(0, 100);
  if (!text) return { tasks: [], projects: [] };
  const pattern = `%${escapeLike(text)}%`;
  const prefix = `${escapeLike(text)}%`;

  // `WEB-42` (or `web-42`) names one task: the project key and its task number.
  const keyed = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/.exec(text);
  // A project's old keys still find its tasks: `OLD-12` works after OLD was changed to NEW.
  const byKey = keyed
    ? and(
        or(
          eq(sql`upper(${projects.key})`, keyed[1].toUpperCase()),
          exists(
            db
              .select({ one: sql`1` })
              .from(projectKeyAliases)
              .where(and(eq(projectKeyAliases.projectId, projects.id), eq(sql`upper(${projectKeyAliases.key})`, keyed[1].toUpperCase()))),
          ),
        ),
        eq(tasks.number, Number(keyed[2])),
      )
    : undefined;

  const taskRows = await db
    .select({
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      category: statuses.category,
      projectUuid: projects.uuid,
      projectName: projects.name,
      projectKey: projects.key,
      parentNumber: parentTask.number,
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId)))
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .leftJoin(parentTask, eq(parentTask.id, tasks.parentTaskId))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        visibleProjects(ws),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        or(ilike(tasks.title, pattern), byKey),
      ),
    )
    .orderBy(...(byKey ? [desc(byKey)] : []), desc(ilike(tasks.title, prefix)), desc(tasks.updatedAt), asc(tasks.id))
    .limit(MAX_TASKS);

  const projectRows = await db
    .select({ uuid: projects.uuid, name: projects.name, key: projects.key })
    .from(projects)
    .where(and(visibleProjects(ws), or(ilike(projects.name, pattern), ilike(projects.key, pattern))))
    .orderBy(desc(ilike(projects.name, prefix)), asc(sql`lower(${projects.name})`), asc(projects.id))
    .limit(MAX_PROJECTS);

  return {
    tasks: taskRows.map((r) => ({
      uuid: r.uuid,
      key: `${r.projectKey}-${r.number}`,
      title: r.title,
      category: r.category,
      parentKey: r.parentNumber ? `${r.projectKey}-${r.parentNumber}` : null,
      project: { uuid: r.projectUuid, name: r.projectName },
    })),
    projects: projectRows,
  };
}
