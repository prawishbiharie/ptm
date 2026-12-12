import "server-only";
import { and, desc, eq, exists, ilike, inArray, isNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/server/db";
import { labels, projects, statuses, taskAssignees, taskLabels, tasks, users, workspaceMembers } from "@/server/db/schema";
import { addDays } from "@/lib/dates";
import { parseSearchQuery, toTsQuery, type ParsedQuery } from "@/lib/search-query";
import { visibleProjects } from "@/server/projects/queries";
import type { StatusCategory } from "@/lib/task-fields";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** A piece of text with the matched words marked: odd-numbered parts are the matches. */
export type Highlighted = string[];

export type FullSearchTask = {
  uuid: string;
  key: string;
  title: Highlighted;
  category: StatusCategory;
  project: { uuid: string; name: string };
  /** Where the words were found besides the title, if anywhere. */
  description: Highlighted | null;
  comment: { author: string; text: Highlighted } | null;
};

export type FullSearchResults = { query: ParsedQuery; tasks: FullSearchTask[]; truncated: boolean; unknown: string[] };

/** Results per page; "Show more" asks for a multiple of it, up to MAX_LIMIT. */
export const SEARCH_PAGE = 40;
export const MAX_SEARCH_LIMIT = 400;
const START = "‹";
const STOP = "›";
const TITLE_HEADLINE = `StartSel=${START}, StopSel=${STOP}, HighlightAll=true`;
const HEADLINE = `StartSel=${START}, StopSel=${STOP}, MaxWords=22, MinWords=10, MaxFragments=1`;

/** Splits text marked by `ts_headline` into parts: even index plain, odd index matched. */
function split(marked: string): Highlighted {
  return marked.split(new RegExp(`[${START}${STOP}]`));
}

const PRIORITIES: Record<string, "urgent" | "high" | "medium" | "low" | "none"> = {
  p1: "urgent", urgent: "urgent", p2: "high", high: "high", p3: "medium", medium: "medium", p4: "low", low: "low", none: "none",
};

/**
 * Searches tasks the member can open: words in the title, description or comments (every word must appear, the last
 * ones as word starts), narrowed by filters (see src/lib/search-query.ts). Uses the full-text indexes. Words only:
 * newest first when there are no words. Returns what each hit matched, with the matched words marked.
 */
export async function fullSearch(ws: WorkspaceContext, input: string, today: string, limit = SEARCH_PAGE): Promise<FullSearchResults> {
  const LIMIT = Math.min(Math.max(limit, SEARCH_PAGE), MAX_SEARCH_LIMIT);
  const query = parseSearchQuery(input);
  const tsq = toTsQuery(query.words);
  const unknown: string[] = [];
  const conditions: SQL[] = [];

  for (const { key, value } of query.filters) {
    const v = value.toLowerCase();
    if (key === "is") {
      const sets: Record<string, StatusCategory[]> = { open: ["not_started", "active"], done: ["done"], canceled: ["canceled"], closed: ["done", "canceled"] };
      if (sets[v]) conditions.push(inArray(statuses.category, sets[v]));
      else unknown.push(`is:${value}`);
    } else if (key === "assignee") {
      if (v === "me") conditions.push(exists(db.select({ one: sql`1` }).from(taskAssignees).where(and(eq(taskAssignees.taskId, tasks.id), eq(taskAssignees.memberId, ws.memberId)))));
      else if (v === "none") conditions.push(notExists(db.select({ one: sql`1` }).from(taskAssignees).where(eq(taskAssignees.taskId, tasks.id))));
      else
        conditions.push(
          exists(
            db
              .select({ one: sql`1` })
              .from(taskAssignees)
              .innerJoin(workspaceMembers, eq(workspaceMembers.id, taskAssignees.memberId))
              .innerJoin(users, eq(users.id, workspaceMembers.userId))
              .where(and(eq(taskAssignees.taskId, tasks.id), ilike(users.name, `%${value.replace(/[\\%_]/g, "\\$&")}%`))),
          ),
        );
    } else if (key === "project") {
      const like = `%${value.replace(/[\\%_]/g, "\\$&")}%`;
      conditions.push(or(sql`upper(${projects.key}) = ${value.toUpperCase()}`, ilike(projects.name, like))!);
    } else if (key === "label") {
      conditions.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(taskLabels)
            .innerJoin(labels, eq(labels.id, taskLabels.labelId))
            .where(and(eq(taskLabels.taskId, tasks.id), sql`lower(${labels.name}) = ${v}`)),
        ),
      );
    } else if (key === "priority") {
      if (PRIORITIES[v]) conditions.push(eq(tasks.priority, PRIORITIES[v]));
      else unknown.push(`priority:${value}`);
    } else if (key === "due") {
      const day = sql`(${tasks.dueAt} at time zone 'UTC')::date`;
      const open = inArray(statuses.category, ["not_started", "active"]);
      if (v === "overdue") conditions.push(and(sql`${day} < ${today}::date`, open)!);
      else if (v === "today") conditions.push(sql`${day} = ${today}::date`);
      else if (v === "tomorrow") conditions.push(sql`${day} = ${addDays(today, 1)}::date`);
      else if (v === "week") conditions.push(sql`${day} between ${today}::date and ${addDays(today, 7)}::date`);
      else if (v === "none") conditions.push(sql`${tasks.dueAt} is null`);
      else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) conditions.push(sql`${day} = ${v}::date`);
      else unknown.push(`due:${value}`);
    }
  }

  if (query.words.length > 0 && !tsq) return { query, tasks: [], truncated: false, unknown };
  if (query.words.length === 0 && conditions.length === 0) return { query, tasks: [], truncated: false, unknown };

  const q = tsq ? sql`to_tsquery('simple', ${tsq})` : null;
  const commentMatch = q
    ? sql`exists (select 1 from comments cm where cm.task_id = ${tasks.id} and cm.deleted_at is null and cm.search_vector @@ ${q})`
    : null;
  const rank = q
    ? sql<number>`ts_rank(${tasks.searchVector}, ${q}) + coalesce((select max(ts_rank(cm.search_vector, ${q})) * 0.5 from comments cm where cm.task_id = ${tasks.id} and cm.deleted_at is null and cm.search_vector @@ ${q}), 0)`
    : null;

  const rows = await db
    .select({
      uuid: tasks.uuid,
      number: tasks.number,
      projectKey: projects.key,
      projectUuid: projects.uuid,
      projectName: projects.name,
      category: statuses.category,
      title: q ? sql<string>`ts_headline('simple', ${tasks.title}, ${q}, ${TITLE_HEADLINE})` : tasks.title,
      description: q
        ? sql<string | null>`case when to_tsvector('simple', ptm_doc_text(${tasks.description})) @@ ${q} then ts_headline('simple', ptm_doc_text(${tasks.description}), ${q}, ${HEADLINE}) end`
        : sql<string | null>`null`,
      commentText: q
        ? sql<string | null>`(select ts_headline('simple', ptm_doc_text(cm.body), ${q}, ${HEADLINE}) from comments cm where cm.task_id = ${tasks.id} and cm.deleted_at is null and cm.search_vector @@ ${q} order by ts_rank(cm.search_vector, ${q}) desc, cm.id desc limit 1)`
        : sql<string | null>`null`,
      commentAuthor: q
        ? sql<string | null>`(select u.name from comments cm join workspace_members m on m.id = cm.author_member_id join users u on u.id = m.user_id where cm.task_id = ${tasks.id} and cm.deleted_at is null and cm.search_vector @@ ${q} order by ts_rank(cm.search_vector, ${q}) desc, cm.id desc limit 1)`
        : sql<string | null>`null`,
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId)))
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        visibleProjects(ws),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        q ? or(sql`${tasks.searchVector} @@ ${q}`, commentMatch!) : undefined,
        ...conditions,
      ),
    )
    .orderBy(...(rank ? [desc(rank)] : []), desc(tasks.updatedAt), desc(tasks.id))
    .limit(LIMIT + 1);

  return {
    query,
    truncated: rows.length > LIMIT,
    unknown,
    tasks: rows.slice(0, LIMIT).map((r) => ({
      uuid: r.uuid,
      key: `${r.projectKey}-${r.number}`,
      title: split(r.title),
      category: r.category,
      project: { uuid: r.projectUuid, name: r.projectName },
      description: r.description ? split(r.description) : null,
      comment: r.commentText ? { author: r.commentAuthor ?? "Someone", text: split(r.commentText) } : null,
    })),
  };
}
