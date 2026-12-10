"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { addComment, deleteComment, editComment } from "@/server/comments/comments";
import { findProjectForUser } from "@/server/projects/queries";
import { isBlank, MAX_COMMENT_LENGTH, type RichText } from "@/lib/rich-text";

const bodySchema = z
  .object({ type: z.literal("doc"), content: z.array(z.unknown()).optional() })
  .refine((doc) => JSON.stringify(doc).length <= MAX_COMMENT_LENGTH);

export type CommentResult = { ok: true } | { ok: false; error: string };

/** Parses the ids and the comment text shared by every comment action, then finds the project. */
async function open(projectUuid: string, id: string, body?: unknown) {
  const ids = z.object({ projectUuid: z.uuid(), id: z.uuid() }).safeParse({ projectUuid, id });
  if (!ids.success) return { ok: false, error: "That comment is not valid." } as const;
  let doc: RichText | undefined;
  if (body !== undefined) {
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: "That comment is too long." } as const;
    doc = parsed.data as RichText;
    if (isBlank(doc)) return { ok: false, error: "Write a comment first." } as const;
  }
  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." } as const;
  return { ok: true, found, id: ids.data.id, doc, projectUuid: ids.data.projectUuid } as const;
}

/** Adds a comment to a task of a project the signed-in member can use. */
export async function addCommentAction(projectUuid: string, taskUuid: string, body: unknown): Promise<CommentResult> {
  const ctx = await open(projectUuid, taskUuid, body);
  if (!ctx.ok) return ctx;
  if (!(await withinContentLimit("comment"))) return { ok: false, error: TOO_FAST };
  if (!(await addComment(ctx.found.workspace, ctx.found.project.id, ctx.id, ctx.doc!))) return { ok: false, error: "That task no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Changes the text of the member's own comment. */
export async function editCommentAction(projectUuid: string, commentUuid: string, body: unknown): Promise<CommentResult> {
  const ctx = await open(projectUuid, commentUuid, body);
  if (!ctx.ok) return ctx;
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  if (!(await editComment(ctx.found.workspace, ctx.found.project.id, ctx.id, ctx.doc!))) return { ok: false, error: "You can only edit your own comments." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Removes a comment (its author, or an Owner or Admin, may). */
export async function deleteCommentAction(projectUuid: string, commentUuid: string): Promise<CommentResult> {
  const ctx = await open(projectUuid, commentUuid);
  if (!ctx.ok) return ctx;
  if (!(await deleteComment(ctx.found.workspace, ctx.found.project.id, ctx.id))) return { ok: false, error: "You cannot delete that comment." };
  revalidatePath("/", "layout");
  return { ok: true };
}
