import { UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { toneClass, toneFor, type Tone } from "./tone";

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * A person as tinted initials. `id` (the member's public uuid) picks a stable tone unless `tone` is given.
 * Pass `name={null}` for an unassigned task: a dashed circle with a person outline.
 */
export function Avatar({
  name,
  id,
  tone,
  size = 24,
  ring = false,
  className,
}: {
  name: string | null;
  id?: string;
  tone?: Tone;
  size?: number;
  ring?: boolean;
  className?: string;
}) {
  const base = "inline-flex flex-none items-center justify-center rounded-full font-medium";
  const ringClass = ring ? "ring-2 ring-s1" : "";
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };

  if (name === null) {
    return (
      <span
        role="img"
        aria-label="Unassigned"
        title="Unassigned"
        style={style}
        className={cn(base, "border border-dashed border-line-strong text-fg-3", ringClass, className)}
      >
        <UserRound size={Math.round(size * 0.55)} strokeWidth={1.75} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      style={style}
      className={cn(base, toneClass[tone ?? toneFor(id ?? name)], ringClass, className)}
    >
      <span aria-hidden="true">{initialsOf(name)}</span>
    </span>
  );
}

/** Overlapping avatars with a surface-colored ring; shows at most `max`, then a "+N" count. */
export function AvatarStack({
  people,
  max = 3,
  size = 26,
}: {
  people: Array<{ id: string; name: string }>;
  max?: number;
  size?: number;
}) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex flex-none items-center -space-x-1.5 [&>*]:flex-none">
      {shown.map((person) => (
        <Avatar key={person.id} id={person.id} name={person.name} size={size} ring />
      ))}
      {extra > 0 && (
        <span
          role="img"
          aria-label={`and ${extra} more: ${people.slice(max).map((p) => p.name).join(", ")}`}
          title={people.slice(max).map((p) => p.name).join(", ")}
          style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
          className="inline-flex flex-none items-center justify-center rounded-full bg-neutral-tint font-medium text-fg-2 ring-2 ring-s1"
        >
          <span aria-hidden="true">+{extra}</span>
        </span>
      )}
    </div>
  );
}
