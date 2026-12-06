"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { RichText } from "@/lib/rich-text";
import type { CommentRow } from "@/server/comments/queries";
import { addCommentAction, deleteCommentAction, editCommentAction } from "./comment-actions";
import { CommentBody, CommentComposer } from "./comment-editor";
import type { Person } from "./task-property-pills";

/** "just now", "5 min ago", "3 h ago", or the date for anything older than a day. */
function ago(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * The "Comments" block of the task panel: the conversation oldest first, then a box to add to it.
 * You can edit your own comments and delete them; Owners and Admins can delete anyone's.
 */
export function CommentsSection({
  projectUuid,
  taskUuid,
  comments,
  people,
  currentMemberUuid,
  canModerate,
}: {
  projectUuid: string;
  taskUuid: string;
  comments: CommentRow[];
  people: Person[];
  currentMemberUuid: string;
  canModerate: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CommentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(body: RichText) {
    const result = await addCommentAction(projectUuid, taskUuid, body);
    return result.ok ? null : result.error;
  }

  async function save(commentUuid: string, body: RichText) {
    const result = await editCommentAction(projectUuid, commentUuid, body);
    if (!result.ok) return result.error;
    setEditing(null);
    return null;
  }

  async function remove(comment: CommentRow) {
    setBusy(true);
    const result = await deleteCommentAction(projectUuid, comment.uuid);
    setBusy(false);
    setDeleting(null);
    setError(result.ok ? null : result.error);
  }

  return (
    <section aria-label="Comments" className="mt-8 border-t border-line pt-5">
      <h2 className="m-0 text-[13px] font-medium text-fg">
        Comments {comments.length > 0 && <span className="font-normal text-fg-3">{comments.length}</span>}
      </h2>

      {comments.length > 0 && (
        <ul className="m-0 mt-3 flex list-none flex-col gap-4 p-0">
          {comments.map((comment) => {
            const mine = comment.author.uuid === currentMemberUuid;
            return (
              <li key={comment.uuid} className="flex gap-2.5">
                <Avatar name={comment.author.name} id={comment.author.uuid} size={24} className="mt-0.5 flex-none" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-fg">{comment.author.name}</span>
                    <time dateTime={comment.createdAt} suppressHydrationWarning className="flex-none text-xs text-fg-3">
                      {ago(comment.createdAt)}
                    </time>
                    {comment.editedAt && <span className="text-xs text-fg-3">edited</span>}
                    {(mine || canModerate) && (
                      <Menu>
                        <MenuTrigger
                          aria-label="Comment actions"
                          title="Comment actions"
                          className="ml-auto inline-flex size-6 flex-none items-center justify-center rounded-md text-fg-3 hover:bg-hover hover:text-fg"
                        >
                          <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
                        </MenuTrigger>
                        <MenuContent align="end">
                          {mine && <MenuItem onClick={() => setEditing(comment.uuid)}>Edit</MenuItem>}
                          <MenuItem destructive onClick={() => setDeleting(comment)}>
                            Delete
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    )}
                  </div>
                  <div className="mt-1">
                    {editing === comment.uuid ? (
                      <CommentComposer
                        people={people}
                        initial={comment.body}
                        submitLabel="Save"
                        autoFocus
                        onSubmit={(body) => save(comment.uuid, body)}
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <CommentBody body={comment.body} />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4">
        <CommentComposer people={people} submitLabel="Comment" onSubmit={add} />
      </div>
      <p role="status" className="mt-2 text-xs text-danger-text empty:hidden">
        {error}
      </p>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete this comment?</DialogTitle>
          <DialogDescription className="mt-1.5">It will be removed from the task.</DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" onClick={() => deleting && void remove(deleting)} disabled={busy}>
              Delete comment
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
