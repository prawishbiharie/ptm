/**
 * A rich-text document as stored in the database: Tiptap's JSON (`{ type: "doc", content: [...] }`).
 * The editor is the only thing that reads the inside; everywhere else it travels as one opaque value.
 */
export type RichText = { type: "doc"; content?: unknown[] };

/** The longest description we store, measured as JSON text. */
export const MAX_RICH_TEXT_LENGTH = 200_000;

/** The longest comment we store, measured as JSON text. */
export const MAX_COMMENT_LENGTH = 20_000;

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Node[] };

function walk(node: Node, visit: (node: Node) => void) {
  visit(node);
  for (const child of node.content ?? []) walk(child, visit);
}

/** The public ids of every member @mentioned in the document, without repeats. */
export function mentionedIds(doc: RichText): string[] {
  const ids = new Set<string>();
  walk(doc as Node, (node) => {
    if (node.type === "mention" && typeof node.attrs?.id === "string") ids.add(node.attrs.id);
  });
  return [...ids];
}

/** True when the document has no visible text and no mention. */
export function isBlank(doc: RichText): boolean {
  let blank = true;
  walk(doc as Node, (node) => {
    if (node.type === "mention" || (node.type === "text" && node.text?.trim())) blank = false;
  });
  return blank;
}

/** Turns mentions of anyone not in `allowed` into plain "@name" text, so a mention always points at a real member. */
export function keepOnlyMentionsOf(doc: RichText, allowed: Set<string>): RichText {
  function fix(node: Node): Node {
    if (node.type === "mention" && !(typeof node.attrs?.id === "string" && allowed.has(node.attrs.id))) {
      return { type: "text", text: `@${String(node.attrs?.label ?? "someone")}` };
    }
    return node.content ? { ...node, content: node.content.map(fix) } : node;
  }
  return fix(doc as Node) as RichText;
}

/** The document as one line of plain text (mentions as "@name"), cut to `max` characters. */
export function plainText(doc: RichText, max = 100): string {
  const parts: string[] = [];
  walk(doc as Node, (node) => {
    if (node.type === "text" && node.text) parts.push(node.text);
    else if (node.type === "mention") parts.push(`@${String(node.attrs?.label ?? "someone")}`);
    else if (node.type === "paragraph" || node.type === "hardBreak" || node.type === "listItem" || node.type === "taskItem") parts.push(" ");
  });
  const text = parts.join("").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
