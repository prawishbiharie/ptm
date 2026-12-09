"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import type { RichText } from "@/lib/rich-text";

/** How long typing must pause before the description is saved. Leaving the field saves at once. */
const SAVE_DELAY_MS = 800;
/** How long to wait before trying a failed save again. */
const RETRY_DELAY_MS = 5000;
const MAX_RETRIES = 12;

/**
 * The task description: rich text typed in place, with Markdown shortcuts (`# ` heading, `- ` list,
 * `1. ` numbered list, `> ` quote, `**bold**`, `_italic_`, backticks for code). It saves by itself
 * once typing pauses, when focus leaves, and when the panel closes. Escape leaves the field first
 * (a second Escape closes the panel). Links open with Ctrl or Cmd+click, since a plain click edits.
 */
export function DescriptionField({ initial, onSave }: { initial: RichText | null; onSave: (next: RichText | null) => Promise<boolean> | void }) {
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const retries = useRef(0);
  const latest = useRef<RichText | null>(initial);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  }, [onSave]);

  function flush() {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const sent = latest.current;
    // A save that did not reach the server (offline, a restart) is tried again on the next pause, blur or close,
    // unless something newer was typed in the meantime (that will be saved anyway).
    void Promise.resolve(save.current(sent)).then((ok) => {
      if (ok !== false) retries.current = 0;
      else if (latest.current === sent && retries.current < MAX_RETRIES) {
        retries.current += 1;
        dirty.current = true;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, RETRY_DELAY_MS);
      }
    });
  }

  const editor = useEditor({
    // Rendering the editor on the server would not match the browser, so it starts after hydration.
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true } }),
      Placeholder.configure({ placeholder: "Add a description" }),
    ],
    // The stored document is Tiptap's own JSON; anything it does not understand is dropped on load.
    content: (initial as JSONContent | null) ?? undefined,
    editorProps: {
      attributes: { "aria-label": "Description", "aria-multiline": "true", class: "rich-text min-h-[3.5rem] outline-none" },
      handleKeyDown: (view, event) => {
        if (event.key !== "Escape") return false;
        view.dom.blur();
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      latest.current = current.isEmpty ? null : (current.getJSON() as RichText);
      dirty.current = true;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    onBlur: flush,
  });

  // Whatever was typed last is saved when the panel goes away or another task opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on unmount; `flush` only reads refs
  useEffect(() => flush, []);

  return (
    <div
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest("a");
        if (link && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          window.open(link.href, "_blank", "noopener,noreferrer");
        }
      }}
      className="-mx-2 mt-5 rounded-control px-2 py-1.5 text-[14px] leading-relaxed text-fg-2 hover:bg-hover focus-within:bg-transparent focus-within:ring-2 focus-within:ring-accent-tint"
    >
      <EditorContent editor={editor} />
    </div>
  );
}
