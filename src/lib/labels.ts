import type { Tone } from "@/components/ui/tone";

/** A label as the UI sees it (public id only). Labels belong to the Workspace, so every project offers the same ones. */
export type LabelSummary = { uuid: string; name: string; color: Tone };

/** The colors a label can have: the app's tints, so labels stay readable in both themes. New labels take them in turn. */
export const labelColors: Tone[] = ["accent", "success", "warning", "danger", "neutral"];

/** The longest label name, in characters. */
export const MAX_LABEL_NAME_LENGTH = 40;

/** Trims a label name and collapses runs of spaces. */
export function cleanLabelName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

/** Reads a stored color; anything unknown is neutral. */
export function parseLabelColor(raw: string): Tone {
  return (labelColors as string[]).includes(raw) ? (raw as Tone) : "neutral";
}

/** Stands for "no label" inside the label filter. */
export const NO_LABEL = "none";
