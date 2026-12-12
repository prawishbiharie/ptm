"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useModKey } from "@/lib/use-mod-key";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";

const ShortcutsContext = createContext<{ open: () => void } | null>(null);

/** Opens the keyboard shortcuts list from anywhere inside the app shell. */
export function useShortcuts() {
  const context = useContext(ShortcutsContext);
  if (!context) throw new Error("useShortcuts must be used inside ShortcutsProvider");
  return context;
}


/** One key as it is drawn here: the same look as `Kbd`, which hides itself on touch screens (this list must not). */
function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex min-w-6 justify-center rounded border border-line-strong px-1.5 font-mono text-[11px] leading-5 text-fg-2">{children}</kbd>;
}

/** Each way to do one thing is a list of keys pressed together; "mod" is Cmd on a Mac and Ctrl elsewhere. */
type Row = { label: string; ways: string[][] };
type Section = { title: string; rows: Row[] };

const SECTIONS: Section[] = [
  {
    title: "Anywhere",
    rows: [
      { label: "New task", ways: [["C"]] },
      { label: "Go to My Tasks", ways: [["M"]] },
      { label: "Go to the Calendar", ways: [["L"]] },
      { label: "Go to the Inbox", ways: [["I"]] },
      { label: "Go to All projects", ways: [["P"]] },
      { label: "Search all tasks", ways: [["/"]] },
      { label: "Search and commands", ways: [["mod", "K"]] },
      { label: "Show or hide the sidebar", ways: [["["], ["mod", "B"]] },
      { label: "Move the focused project in the sidebar", ways: [["Alt", "↑"], ["Alt", "↓"]] },
      { label: "Undo deleting or completing a task", ways: [["mod", "Z"]] },
      { label: "Close a dialog or the task panel", ways: [["Esc"]] },
      { label: "This list", ways: [["?"]] },
    ],
  },
  {
    title: "New task box",
    rows: [
      { label: "Create the task", ways: [["Enter"]] },
      { label: "Create it and add another", ways: [["mod", "Enter"]] },
    ],
  },
  {
    title: "Comments",
    rows: [
      { label: "Post the comment", ways: [["mod", "Enter"]] },
      { label: "Mention someone", ways: [["@"]] },
      { label: "Choose in the mention list", ways: [["↑"], ["↓"]] },
      { label: "Insert the choice", ways: [["Enter"], ["Tab"]] },
    ],
  },
  {
    title: "Calendar",
    rows: [
      { label: "Previous or next month or week", ways: [["←"], ["→"]] },
      { label: "Back to today", ways: [["T"]] },
      { label: "Add a task on a day", ways: [["Double-click"]] },
    ],
  },
  {
    title: "Board",
    rows: [
      { label: "Open a card", ways: [["Enter"]] },
      { label: "Pick up a card, or drop it", ways: [["Space"]] },
      { label: "Move it between columns", ways: [["←"], ["→"]] },
      { label: "Move it up or down a column", ways: [["↑"], ["↓"]] },
      { label: "Cancel the move", ways: [["Esc"]] },
    ],
  },
];

/**
 * Holds the keyboard shortcuts list for the whole shell: `?` (outside text fields) or "Keyboard shortcuts" in the
 * account menu opens it. Keep `SECTIONS` in step with the shortcuts the app really has.
 */
export function ShortcutsProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const modKey = useModKey();
  const value = useMemo(() => ({ open: () => setIsOpen(true) }), []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      // Another dialog (quick-add, the palette) keeps the keyboard while it is open; this one closes itself with `?` too.
      if (!isOpen && document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      setIsOpen((open) => !open);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const draw = (key: string) => <Key key={key}>{key === "mod" ? modKey : key}</Key>;

  return (
    <ShortcutsContext.Provider value={value}>
      {children}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-xl">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogClose className="rounded-control px-2 py-1 text-[13px] text-fg-2 hover:bg-hover hover:text-fg">Close</DialogClose>
          </div>
          <div className="max-h-[70vh] space-y-5 overflow-y-auto px-5 py-4">
            {SECTIONS.map((section) => (
              <section key={section.title}>
                <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-fg-3">{section.title}</h3>
                <ul className="divide-y divide-line">
                  {section.rows.map((row) => (
                    <li key={row.label} className="flex items-center justify-between gap-4 py-2 text-sm text-fg">
                      <span>{row.label}</span>
                      <span className="flex flex-none items-center gap-1.5">
                        {row.ways.map((way, i) => (
                          <span key={i} className="flex items-center gap-1">
                            {i > 0 && <span className="px-0.5 text-xs text-fg-3">or</span>}
                            {way.map(draw)}
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </ShortcutsContext.Provider>
  );
}
