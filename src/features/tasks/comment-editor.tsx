"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Mention from "@tiptap/extension-mention";
import { Placeholder } from "@tiptap/extensions";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { RichText } from "@/lib/rich-text";
import type { Person } from "./task-property-pills";

type Suggest = { props: SuggestionProps<Person, { id: string; label: string }>; selected: number };

/** How many people the @ list shows at most. */
const MAX_SUGGESTIONS = 6;

/**
 * Connects the editor's mention callbacks (created once) to the component that draws the list.
 * `attach` points it at the component's state setter; the editor calls `show` and `onKey`.
 */
class MentionBridge {
  current: Suggest | null = null;
  private listener: ((next: Suggest | null) => void) | null = null;

  attach(listener: (next: Suggest | null) => void) {
    this.listener = listener;
    return () => {
      this.listener = null;
    };
  }

  show(next: Suggest | null) {
    this.current = next;
    this.listener?.(next);
  }

  pick(index: number) {
    const person = this.current?.props.items[index];
    if (this.current && person) this.current.props.command({ id: person.uuid, label: person.name });
  }

  /** Arrow keys move through the list, Enter or Tab picks, Escape closes it. */
  onKey(event: KeyboardEvent): boolean {
    const current = this.current;
    if (!current) return false;
    const count = current.props.items.length;
    if (event.key === "Escape") {
      this.show(null);
      return true;
    }
    if (count === 0) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const step = event.key === "ArrowDown" ? 1 : -1;
      this.show({ ...current, selected: (current.selected + step + count) % count });
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      this.pick(current.selected);
      return true;
    }
    return false;
  }
}

function extensions(options: { placeholder?: string; people?: Person[]; onSuggest?: (state: Suggest | null) => void; onKey?: (event: KeyboardEvent) => boolean }) {
  const { placeholder, people = [], onSuggest, onKey } = options;
  return [
    StarterKit.configure({ heading: false, horizontalRule: false, link: { openOnClick: false, autolink: true } }),
    ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
    Mention.configure({
      suggestion: {
        char: "@",
        items: ({ query }) => people.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, MAX_SUGGESTIONS),
        render: () => ({
          onStart: (props) => onSuggest?.({ props, selected: 0 }),
          onUpdate: (props) => onSuggest?.({ props, selected: 0 }),
          onKeyDown: ({ event }: SuggestionKeyDownProps) => onKey?.(event) ?? false,
          onExit: () => onSuggest?.(null),
        }),
      },
    }),
  ];
}

/**
 * A comment typed in place, with Markdown shortcuts and `@` to mention a person. Ctrl or Cmd+Enter
 * (or the button) sends it. Escape closes the mention list, then leaves the field.
 * `onSubmit` returns an error message, or null when it worked (the field then clears).
 */
export function CommentComposer({
  people,
  initial,
  placeholder = "Write a comment. Use @ to mention someone.",
  submitLabel,
  autoFocus,
  onSubmit,
  onCancel,
}: {
  people: Person[];
  initial?: RichText;
  placeholder?: string;
  submitLabel: string;
  autoFocus?: boolean;
  onSubmit: (body: RichText) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [empty, setEmpty] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  // The mention list lives in the editor's callbacks, which outlive any one render, so they share this object.
  const [bridge] = useState(() => new MentionBridge());

  useEffect(() => bridge.attach(setSuggest), [bridge]);

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    extensions: extensions({ placeholder, people, onSuggest: (next) => bridge.show(next), onKey: (event) => bridge.onKey(event) }),
    content: (initial as JSONContent | undefined) ?? undefined,
    editorProps: {
      attributes: { "aria-label": "Comment", "aria-multiline": "true", class: "rich-text min-h-[2.75rem] outline-none" },
      handleKeyDown: (view, event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void send();
          return true;
        }
        if (event.key === "Escape" && !bridge.current) {
          view.dom.blur();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: current }) => setEmpty(current.isEmpty),
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  async function send() {
    const current = editorRef.current;
    if (!current || current.isEmpty || sending) return;
    setSending(true);
    setError(null);
    let message: string | null;
    try {
      // A plain copy: the editor's node attributes are not ordinary objects, which server actions can refuse.
      message = await onSubmit(JSON.parse(JSON.stringify(current.getJSON())) as RichText);
    } catch {
      message = "The comment could not be sent. Try again.";
    } finally {
      setSending(false);
    }
    if (message) return setError(message);
    if (!onCancel) current.commands.clearContent(true);
  }

  const rect = suggest?.props.clientRect?.();

  return (
    <div>
      <div className="rounded-control border border-line bg-s0 px-3 py-2 text-[14px] leading-relaxed text-fg-2 focus-within:border-line-strong focus-within:ring-2 focus-within:ring-accent-tint">
        <EditorContent editor={editor} />
      </div>
      <div className="mt-2 flex items-center justify-end gap-2">
        <p role="status" className="mr-auto text-xs text-danger-text empty:hidden">
          {error}
        </p>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={sending}>
            Cancel
          </Button>
        )}
        <Button variant="primary" onClick={() => void send()} disabled={empty || sending} title="Send (Ctrl or Cmd+Enter)">
          {submitLabel}
        </Button>
      </div>

      {suggest && rect && suggest.props.items.length > 0 && (
        <ul
          role="listbox"
          aria-label="People"
          style={{ position: "fixed", left: rect.left, top: rect.bottom + 6 }}
          className="z-50 m-0 min-w-44 list-none rounded-control border border-line-strong bg-s2 p-1 shadow-lg shadow-black/15"
        >
          {suggest.props.items.map((person, index) => (
            <li
              key={person.uuid}
              role="option"
              aria-selected={index === suggest.selected}
              // Mouse down, not click, so the editor keeps its focus.
              onMouseDown={(event) => {
                event.preventDefault();
                bridge.pick(index);
              }}
              className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-fg", index === suggest.selected && "bg-hover")}
            >
              <Avatar name={person.name} id={person.uuid} size={20} />
              <span className="truncate">{person.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A saved comment, read only. */
export function CommentBody({ body }: { body: RichText }) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: false,
    extensions: extensions({}),
    content: body as JSONContent,
    editorProps: { attributes: { class: "rich-text text-[14px] leading-relaxed text-fg-2" } },
  });

  // A comment that was edited shows its new text.
  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(body)) editor.commands.setContent(body as JSONContent);
  }, [editor, body]);

  return (
    <div
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest("a");
        if (link) {
          event.preventDefault();
          window.open(link.href, "_blank", "noopener,noreferrer");
        }
      }}
    >
      <EditorContent editor={editor} />
    </div>
  );
}
