"use client";

import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { cn } from "@/lib/cn";

export const Dialog = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;

/**
 * A modal dialog: dimmed backdrop, 16px radius, hairline border. Focus is trapped while open and
 * Escape closes it. `placement="top"` sits near the top like a capture box or palette (quick-add);
 * the default is centered. `placement="sheet"` is the same on a desktop but rises from the bottom edge on a phone. Give it a `DialogTitle` (visible or `sr-only`) so it has an accessible name.
 */
export function DialogContent({
  placement = "center",
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof BaseDialog.Popup>, "className"> & { placement?: "center" | "top" | "sheet"; className?: string }) {
  const sheet = placement === "sheet";
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-black/40" />
      <BaseDialog.Viewport className={cn("fixed inset-0 z-50 flex justify-center p-4", placement === "center" ? "items-center" : "items-start pt-[14vh]", sheet && "max-md:items-end max-md:p-0 max-md:pt-0")}>
        <BaseDialog.Popup
          {...props}
          className={cn(
            "w-full max-w-lg rounded-dialog border border-line-strong bg-s2 shadow-xl shadow-black/20 outline-none",
            sheet && "max-md:max-w-none max-md:rounded-b-none max-md:rounded-t-[20px] max-md:border-x-0 max-md:border-b-0 max-md:pb-[env(safe-area-inset-bottom)]",
            className,
          )}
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
