import type { Tone } from "@/components/ui/tone";

/** A label as the UI sees it (public id only). Labels belong to the Workspace, so every project offers the same ones. */
export type LabelSummary = { uuid: string; name: string; color: LabelColor };

/**
 * A label's color: one of the app's five tints (so it follows the theme exactly) or any "#rrggbb" color. A hex color is drawn
 * as a tint of itself with text mixed toward the theme's text color, so every color stays readable in light and dark.
 */
export type LabelColor = Tone | `#${string}`;

/** The colors offered as one-click choices, in the order shown. New labels take them in turn. */
export const labelPresets: { value: LabelColor; name: string }[] = [
  { value: "accent", name: "Blue" },
  { value: "success", name: "Green" },
  { value: "warning", name: "Amber" },
  { value: "danger", name: "Red" },
  { value: "neutral", name: "Gray" },
  { value: "#8b5cf6", name: "Purple" },
  { value: "#ec4899", name: "Pink" },
  { value: "#f97316", name: "Orange" },
  { value: "#eab308", name: "Yellow" },
  { value: "#84cc16", name: "Lime" },
  { value: "#14b8a6", name: "Teal" },
  { value: "#06b6d4", name: "Cyan" },
  { value: "#0ea5e9", name: "Sky" },
  { value: "#6366f1", name: "Indigo" },
  { value: "#f43f5e", name: "Rose" },
  { value: "#a16207", name: "Brown" },
];

/** The five tints that are theme tokens rather than hex values. */
export const toneColors: Tone[] = ["accent", "success", "warning", "danger", "neutral"];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** True for a "#rrggbb" color. */
export function isHexColor(raw: string): raw is `#${string}` {
  return HEX_COLOR.test(raw);
}

/** The longest label name, in characters. */
export const MAX_LABEL_NAME_LENGTH = 40;

/** Trims a label name and collapses runs of spaces. */
export function cleanLabelName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

/** Reads a stored or submitted color: a known tint or a hex color (lowercased); anything else is neutral. */
export function parseLabelColor(raw: string): LabelColor {
  if ((toneColors as string[]).includes(raw)) return raw as Tone;
  return isHexColor(raw) ? (raw.toLowerCase() as LabelColor) : "neutral";
}

/** The name of a color for screen readers and tooltips: the preset's name, or the hex value. */
export function labelColorName(color: LabelColor): string {
  return labelPresets.find((p) => p.value === color)?.name ?? color.toUpperCase();
}

/** Stands for "no label" inside the label filter. */
export const NO_LABEL = "none";
