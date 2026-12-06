"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** What the dialog asks about: a task that is about to be marked Done while some subtasks are still open. */
export type OpenSubtasksPrompt = { title: string; count: number };

/**
 * Asks before a task with open subtasks is marked Done. Completing a task never completes its
 * subtasks, so the answer is only "mark it Done anyway" or "leave it as it is".
 */
export function OpenSubtasksDialog({ prompt, onResolve }: { prompt: OpenSubtasksPrompt | null; onResolve: (confirmed: boolean) => void }) {
  return (
    <Dialog open={prompt !== null} onOpenChange={(open) => !open && onResolve(false)}>
      <DialogContent className="max-w-sm p-5">
        <DialogTitle>Mark as done with open subtasks?</DialogTitle>
        <DialogDescription className="mt-1.5">
          “{prompt?.title}” has {prompt?.count} open {prompt?.count === 1 ? "subtask" : "subtasks"}. They stay open.
        </DialogDescription>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
          <Button variant="primary" onClick={() => onResolve(true)}>Mark as done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
