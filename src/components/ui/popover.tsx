"use client";

import { Popover as BasePopover } from "@base-ui/react/popover";
import { cn } from "@/lib/cn";
import { surfaceClass } from "./surface";

export const Popover = BasePopover.Root;

export function PopoverTrigger({ className, ...props }: React.ComponentProps<typeof BasePopover.Trigger>) {
  return <BasePopover.Trigger {...props} className={className} />;
}

export function PopoverContent({
  align = "start",
  side = "bottom",
  className,
  children,
}: {
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner side={side} align={align} sideOffset={6} className="z-50">
        <BasePopover.Popup className={cn(surfaceClass, "min-w-52", className)}>{children}</BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}
