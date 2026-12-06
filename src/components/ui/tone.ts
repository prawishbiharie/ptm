export type Tone = "accent" | "success" | "warning" | "danger" | "neutral";

/** Tinted background plus readable text for each tone. Shared by avatars, project icons, pills and chips. */
export const toneClass: Record<Tone, string> = {
  accent: "bg-accent-tint text-accent-text",
  success: "bg-success-tint text-success-text",
  warning: "bg-warning-tint text-warning-text",
  danger: "bg-danger-tint text-danger-text",
  neutral: "bg-neutral-tint text-fg-2",
};

const rotation: Tone[] = ["accent", "success", "warning", "danger"];

/** Picks a stable tone for a person or project from its public id, so the same item always looks the same. */
export function toneFor(id: string): Tone {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return rotation[hash % rotation.length];
}
