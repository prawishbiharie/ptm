/**
 * A rich-text document as stored in the database: Tiptap's JSON (`{ type: "doc", content: [...] }`).
 * The editor is the only thing that reads the inside; everywhere else it travels as one opaque value.
 */
export type RichText = { type: "doc"; content?: unknown[] };

/** The longest description we store, measured as JSON text. */
export const MAX_RICH_TEXT_LENGTH = 200_000;
