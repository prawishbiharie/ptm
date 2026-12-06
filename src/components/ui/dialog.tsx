"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { cn } from "@/lib/cn";

export const Dialog = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;

/**
 * A modal dialog: dimmed backdrop, 16px radius, hairline border. Focus is trapped while open and
 * Escape closes it. `placement="top"` sits near the top like a capture box or palette (quick-add);
 * the default is centered. Give it a `DialogTitle` (visible or `sr-only`) so it has an accessible name.
 */
export function DialogContent({
  placement = "center",
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof BaseDialog.Popup>, "className"> & { placement?: "center" | "top"; className?: string }) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-black/40" />
      <BaseDialog.Viewport className={cn("fixed inset-0 z-50 flex justify-center p-4", placement === "top" ? "items-start pt-[14vh]" : "items-center")}>
        <BaseDialog.Popup
          {...props}
          className={cn("w-full max-w-lg rounded-dialog border border-line-strong bg-s2 shadow-xl shadow-black/20 outline-none", className)}
        >
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  );
}

export function DialogTitle({ className, ...props }: React.ComponentProps<typeof BaseDialog.Title>) {
  return <BaseDialog.Title {...props} className={cn("text-[15px] font-medium text-fg", className as string | undefined)} />;
}

export function DialogDescription({ className, ...props }: React.ComponentProps<typeof BaseDialog.Description>) {
  return <BaseDialog.Description {...props} className={cn("text-[13px] text-fg-2", className as string | undefined)} />;
}
