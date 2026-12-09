"use client";

import { useState, useTransition } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import { canChangeMember, canManageMembers, roleLabel, rolesAssignableBy, type WorkspaceRole } from "@/lib/roles";
import type { MemberRow } from "@/server/workspaces/members";
import type { PendingInvitation } from "@/server/workspaces/invitations";
import {
  changeRoleAction,
  inviteAction,
  leaveWorkspaceAction,
  removeMemberAction,
  revokeInvitationAction,
  transferOwnershipAction,
} from "./actions";
import { InviteDialog, type NewInvite } from "./invite-dialog";
import { safe } from "@/lib/safe-action";

const iconButtonClass = "inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 hover:bg-hover hover:text-fg";

/** The Members page body: everyone in the Workspace, pending invitations, and leaving. */
export function MembersList({
  members,
  invitations,
  currentMemberUuid,
  myRole,
}: {
  members: MemberRow[];
  invitations: PendingInvitation[];
  currentMemberUuid: string;
  myRole: WorkspaceRole;
}) {
  const manage = canManageMembers(myRole);
  const roles = rolesAssignableBy(myRole);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<MemberRow | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [handingOver, setHandingOver] = useState<MemberRow | null>(null);
  const [link, setLink] = useState<NewInvite | null>(null);
  const [busy, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error ?? "That did not work.");
      else after?.();
    });
  }

  return (
    <div className="max-w-[900px]">
      <p role="alert" className="mb-3 text-[13px] text-danger-text empty:hidden">
        {error}
      </p>

      <section aria-label="Members">
        <h2 className="m-0 text-[13px] font-medium text-fg">
          Members <span className="font-normal text-fg-3">{members.length}</span>
        </h2>
        <ul className="m-0 mt-2 list-none divide-y divide-line border-y border-line p-0">
          {members.map((member) => {
            const isMe = member.uuid === currentMemberUuid;
            const editable = !isMe && canChangeMember(myRole, member.role);
            return (
              <li key={member.uuid} className="flex min-h-14 items-center gap-3 px-1">
                <Avatar name={member.name} id={member.uuid} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-fg">
                    {member.name} {isMe && <span className="font-normal text-fg-3">(you)</span>}
                  </div>
                  <div className="truncate text-xs text-fg-3">{member.email}</div>
                </div>
                {editable && roles.length > 0 ? (
                  <Menu>
                    <MenuTrigger
                      aria-label={`Role of ${member.name}`}
                      className="inline-flex h-8 items-center gap-1 rounded-control px-2.5 text-[13px] text-fg-2 hover:bg-hover hover:text-fg"
                    >
                      {roleLabel[member.role]}
                      <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
                    </MenuTrigger>
                    <MenuContent align="end">
                      <MenuRadioGroup value={member.role} onValueChange={(role) => run(() => safe(changeRoleAction)(member.uuid, role))}>
                        {roles.map((role) => (
                          <MenuRadioItem key={role} value={role}>
                            {roleLabel[role]}
                          </MenuRadioItem>
                        ))}
                      </MenuRadioGroup>
                    </MenuContent>
                  </Menu>
                ) : (
                  <span className="px-2.5 text-[13px] text-fg-3">{roleLabel[member.role]}</span>
                )}
                {editable ? (
                  <Menu>
                    <MenuTrigger className={iconButtonClass} aria-label={`Actions for ${member.name}`}>
                      <MoreHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
                    </MenuTrigger>
                    <MenuContent align="end">
                      {myRole === "owner" && member.role !== "guest" && <MenuItem onClick={() => setHandingOver(member)}>Make Owner…</MenuItem>}
                      <MenuItem destructive onClick={() => setRemoving(member)}>
                        Remove from Workspace
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                ) : (
                  <span className="size-8 flex-none" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {manage && invitations.length > 0 && (
        <section aria-label="Pending invitations" className="mt-8">
          <h2 className="m-0 text-[13px] font-medium text-fg">
            Pending invitations <span className="font-normal text-fg-3">{invitations.length}</span>
          </h2>
          <ul className="m-0 mt-2 list-none divide-y divide-line border-y border-line p-0">
            {invitations.map((invitation) => (
              <li key={invitation.uuid} className="flex min-h-14 items-center gap-3 px-1">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-fg">{invitation.email}</div>
                  <div className="truncate text-xs text-fg-3">
                    {roleLabel[invitation.role]} · invited by {invitation.invitedBy} · expires{" "}
                    <span suppressHydrationWarning>{new Date(invitation.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const result = await safe(inviteAction)(invitation.email, invitation.role);
                      if (result.ok) setLink({ email: result.email, token: result.token, emailed: result.emailed, emailError: "emailError" in result ? result.emailError : undefined });
                      return result;
                    })
                  }
                >
                  New link
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => run(() => safe(revokeInvitationAction)(invitation.uuid))}>
                  Withdraw
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {myRole !== "owner" ? (
        <div className="mt-10">
          <Button variant="secondary" onClick={() => setLeaving(true)}>
            Leave Workspace
          </Button>
        </div>
      ) : members.length === 1 ? (
        <p className="mt-6 max-w-md text-[13px] text-fg-3">
          It&apos;s just you so far. Invite teammates to share projects, assign tasks and @mention each other.
        </p>
      ) : (
        <p className="mt-10 max-w-md text-xs text-fg-3">
          The Owner cannot leave. To step down, choose Make Owner… from someone else&apos;s “…” menu first.
        </p>
      )}

      <InviteDialog open={link !== null} onOpenChange={(open) => !open && setLink(null)} roles={roles} initial={link} />

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Remove {removing?.name}?</DialogTitle>
          <DialogDescription className="mt-1.5">
            They lose access to this Workspace and their tasks become unassigned. Their comments and history stay.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => removing && run(() => safe(removeMemberAction)(removing.uuid), () => setRemoving(null))}
            >
              Remove
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={handingOver !== null} onOpenChange={(open) => !open && setHandingOver(null)}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Make {handingOver?.name} the Owner?</DialogTitle>
          <DialogDescription className="mt-1.5">
            {handingOver?.name} becomes the Owner and you become an Admin. Only the Owner can hand the Workspace over, so
            you cannot undo this yourself.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => handingOver && run(() => safe(transferOwnershipAction)(handingOver.uuid), () => setHandingOver(null))}
            >
              Make Owner
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={leaving} onOpenChange={setLeaving}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Leave this Workspace?</DialogTitle>
          <DialogDescription className="mt-1.5">
            You lose access to its projects and your tasks here become unassigned. An Owner or Admin can invite you back.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" disabled={busy} onClick={() => run(() => safe(leaveWorkspaceAction)())}>
              Leave Workspace
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
