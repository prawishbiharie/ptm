"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { RichText } from "@/lib/rich-text";
import { timeAgo } from "@/lib/time-ago";
import type { CommentRow } from "@/server/comments/queries";
import { addCommentAction, deleteCommentAction, editCommentAction } from "./comment-actions";
import { CommentBody, CommentComposer } from "./comment-editor";
import type { Person } from "./task-property-pills";
import { safe } from "@/lib/safe-action";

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
  dock,
}: {
  projectUuid: string;
  taskUuid: string;
  comments: CommentRow[];
  people: Person[];
  currentMemberUuid: string;
  canModerate: boolean;
  /** Where the compact comment bar goes on a phone: a box at the bottom of the task page. */
  dock?: HTMLElement | null;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CommentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // After sending from the docked bar, bring the new comment into view once it arrives.
  const sentFromDock = useRef(false);
  const lastComment = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (!sentFromDock.current) return;
    sentFromDock.current = false;
    lastComment.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [comments.length]);

  async function add(body: RichText) {
    const result = await safe(addCommentAction)(projectUuid, taskUuid, body);
    return result.ok ? null : result.error;
  }

  async function addFromDock(body: RichText) {
    const message = await add(body);
    if (!message) sentFromDock.current = true;
    return message;
  }

  async function save(commentUuid: string, body: RichText) {
    const result = await safe(editCommentAction)(projectUuid, commentUuid, body);
    if (!result.ok) return result.error;
    setEditing(null);
    return null;
  }

  async function remove(comment: CommentRow) {
    setBusy(true);
    const result = await safe(deleteCommentAction)(projectUuid, comment.uuid);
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
          {comments.map((comment, index) => {
            const mine = comment.author.uuid === currentMemberUuid;
            return (
              <li key={comment.uuid} ref={index === comments.length - 1 ? lastComment : undefined} className="flex gap-2.5">
                <Avatar name={comment.author.name} id={comment.author.uuid} size={24} className="mt-0.5 flex-none" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-fg">{comment.author.name}</span>
                    <time dateTime={comment.createdAt} suppressHydrationWarning className="flex-none text-xs text-fg-3">
                      {timeAgo(comment.createdAt)}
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

      {/* From 768 px up the box sits here; on a phone it is the docked bar at the bottom of the page. */}
      <div className={dock ? "mt-4 max-md:hidden" : "mt-4"}>
        <CommentComposer people={people} submitLabel="Comment" onSubmit={add} />
      </div>
      {dock &&
        createPortal(
          <div className="border-t border-line bg-s1 px-3 py-2">
            <CommentComposer variant="docked" people={people} placeholder="Add a comment…" submitLabel="Send comment" onSubmit={addFromDock} />
          </div>,
          dock,
        )}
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
