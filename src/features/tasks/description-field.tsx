"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from "@tiptap/react";
import { Bold, Code, Heading2, Italic, List, ListChecks, ListOrdered, Quote, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { RichText } from "@/lib/rich-text";
import { Button } from "@/components/ui/button";

/** What a save answers: the new version, a refusal because someone else saved first (with what is there now), or a failure to retry. */
export type DescriptionSaveResult =
  | { ok: true; version: number | null }
  | { ok: false; conflict?: { description: RichText | null; version: number } };

/** How long typing must pause before the description is saved. Leaving the field saves at once. */
const SAVE_DELAY_MS = 800;
/** How long to wait before trying a failed save again. */
const RETRY_DELAY_MS = 5000;
const MAX_RETRIES = 12;

/**
 * The task description: rich text typed in place, with Markdown shortcuts (`# ` heading, `- ` list,
 * `1. ` numbered list, `[ ] ` checklist, `> ` quote, `**bold**`, `_italic_`, backticks for code). It saves by itself
 * once typing pauses, when focus leaves, and when the panel closes. Escape leaves the field first
 * (a second Escape closes the panel). Links open with Ctrl or Cmd+click, since a plain click edits.
 *
 * Every save names the `version` it started from. When someone else saved in between, nothing is overwritten: the
 * field keeps what this person typed and asks whether to keep it or take the other version. A newer version that
 * arrives while this person is not editing (a page refresh) simply replaces the text.
 */
export function DescriptionField({
  initial,
  version,
  onSave,
}: {
  initial: RichText | null;
  version: number;
  onSave: (next: RichText | null, base: number | null) => Promise<DescriptionSaveResult>;
}) {
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const retries = useRef(0);
  const latest = useRef<RichText | null>(initial);
  const base = useRef(version);
  const save = useRef(onSave);
  // Set while a save was refused because someone else saved first; nothing is saved until the person chooses.
  const [conflict, setConflict] = useState<{ description: RichText | null; version: number } | null>(null);
  const conflictRef = useRef(conflict);
  useEffect(() => {
    save.current = onSave;
    conflictRef.current = conflict;
  }, [onSave, conflict]);

  function flush() {
    window.clearTimeout(timer.current);
    if (!dirty.current || conflictRef.current) return;
    dirty.current = false;
    const sent = latest.current;
    // A save that did not reach the server (offline, a restart) is tried again on the next pause, blur or close,
    // unless something newer was typed in the meantime (that will be saved anyway).
    void save.current(sent, base.current).then((result) => {
      if (result.ok) {
        retries.current = 0;
        if (result.version !== null) base.current = result.version;
      } else if (result.conflict) {
        dirty.current = true;
        conflictRef.current = result.conflict;
        setConflict(result.conflict);
      } else if (latest.current === sent && retries.current < MAX_RETRIES) {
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
      TaskList,
      TaskItem.configure({ nested: true }),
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
      // Copied through JSON: the editor's attribute objects have no prototype, and a server action drops those (a heading's level,
      // a link's address, a checked box would all be lost on the way).
      latest.current = current.isEmpty ? null : (JSON.parse(JSON.stringify(current.getJSON())) as RichText);
      dirty.current = true;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    onBlur: flush,
  });

  // Someone else's newer text (it arrives with a page refresh) replaces this one when nothing is being typed here.
  useEffect(() => {
    if (!editor || version <= base.current || dirty.current || editor.isFocused) return;
    base.current = version;
    latest.current = initial;
    editor.commands.setContent((initial as JSONContent | null) ?? "", { emitUpdate: false });
  }, [editor, version, initial]);

  function useTheirs() {
    if (!editor || !conflict) return;
    editor.commands.setContent((conflict.description as JSONContent | null) ?? "", { emitUpdate: false });
    latest.current = conflict.description;
    base.current = conflict.version;
    dirty.current = false;
    conflictRef.current = null;
    setConflict(null);
  }

  function keepMine() {
    if (!conflict) return;
    base.current = conflict.version;
    conflictRef.current = null;
    setConflict(null);
    dirty.current = true;
    flush();
  }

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
      className="group/desc -mx-2 mt-5 rounded-control px-2 py-1.5 text-[14px] leading-relaxed text-fg-2 hover:bg-hover focus-within:bg-transparent focus-within:ring-2 focus-within:ring-accent-tint"
    >
      {editor && <FormatBar editor={editor} />}
      <EditorContent editor={editor} />
      {conflict && (
        <div role="alert" className="mt-2 rounded-lg bg-warning-tint px-3 py-2 text-[13px] text-fg">
          <p className="m-0">Someone else changed this description while you were editing. Your text is not saved yet.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="primary" onClick={keepMine}>
              Keep mine
            </Button>
            <Button onClick={useTheirs}>Use theirs</Button>
          </div>
        </div>
      )}
    </div>
  );
}

const FORMATS: { label: string; icon: LucideIcon; key: "bold" | "italic" | "heading" | "bulletList" | "orderedList" | "taskList" | "blockquote" | "code"; run: (editor: Editor) => void }[] = [
  { label: "Bold", icon: Bold, key: "bold", run: (e) => e.chain().focus().toggleBold().run() },
  { label: "Italic", icon: Italic, key: "italic", run: (e) => e.chain().focus().toggleItalic().run() },
  { label: "Heading", icon: Heading2, key: "heading", run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { label: "Bulleted list", icon: List, key: "bulletList", run: (e) => e.chain().focus().toggleBulletList().run() },
  { label: "Numbered list", icon: ListOrdered, key: "orderedList", run: (e) => e.chain().focus().toggleOrderedList().run() },
  { label: "Checklist", icon: ListChecks, key: "taskList", run: (e) => e.chain().focus().toggleTaskList().run() },
  { label: "Quote", icon: Quote, key: "blockquote", run: (e) => e.chain().focus().toggleBlockquote().run() },
  { label: "Code", icon: Code, key: "code", run: (e) => e.chain().focus().toggleCode().run() },
];

/**
 * A row of formatting buttons that shows while the description has the focus (it stays out of the way otherwise), so the
 * Markdown shortcuts are not the only way to format. The buttons do not take the focus from the text.
 */
function FormatBar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => Object.fromEntries(FORMATS.map((f) => [f.key, current.isActive(f.key)])) as Record<(typeof FORMATS)[number]["key"], boolean>,
  });
  return (
    <div role="toolbar" aria-label="Formatting" className="-mx-1 mb-1.5 hidden flex-wrap items-center gap-0.5 group-focus-within/desc:flex">
      {FORMATS.map(({ label, icon: Icon, key, run }) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          aria-pressed={active[key]}
          title={label}
          // Keep the text selected and focused while a button is pressed.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => run(editor)}
          className={cn("inline-flex size-7 items-center justify-center rounded-md text-fg-2 hover:bg-hover hover:text-fg", active[key] && "bg-accent-tint text-accent-text")}
        >
          <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
