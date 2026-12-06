import { cn } from "@/lib/cn";
import { toneClass, toneFor, type Tone } from "./tone";

/** A project's icon: its first letter on a tinted rounded square. `id` is the project's public uuid. */
export function ProjectIcon({
  name,
  id,
  tone,
  size = 18,
  className,
}: {
  name: string;
  id?: string;
  tone?: Tone;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.55), borderRadius: size >= 26 ? 8 : 6 }}
      className={cn("inline-flex flex-none items-center justify-center font-semibold", toneClass[tone ?? toneFor(id ?? name)], className)}
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
