import type { ReactNode } from "react";

/**
 * Holds the task panel so it eases in, the way the sidebar does. It stays mounted while another task is chosen (the panel
 * inside is keyed by task and remounts), so only opening the panel animates, not switching tasks. Where the panel sits
 * beside the list it grows from nothing and fades in; where it covers the page (phone, narrow area) the panel slides in
 * itself (see TaskPanel). Reduced motion turns both into an instant change (globals.css).
 */
export function TaskPanelSlot({ children }: { children: ReactNode }) {
  return <div className="flex flex-none overflow-hidden md:@min-[761px]:animate-[panel-push_220ms_ease-out]">{children}</div>;
}
