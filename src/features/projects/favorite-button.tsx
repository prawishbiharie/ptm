"use client";

import { useOptimistic, useTransition } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { setFavoriteAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** The star next to a project's name. Updates instantly and saves in the background. */
export function FavoriteButton({ uuid, isFavorite, className }: { uuid: string; isFavorite: boolean; className?: string }) {
  const [, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(isFavorite);

  return (
    <button
      type="button"
      aria-pressed={optimistic}
      aria-label={optimistic ? "Remove from favorites" : "Add to favorites"}
      title={optimistic ? "Remove from favorites" : "Add to favorites"}
      onClick={() =>
        startTransition(async () => {
          setOptimistic(!optimistic);
          await safe(setFavoriteAction)(uuid, !optimistic);
        })
      }
      className={cn("touch-target inline-flex size-7 flex-none items-center justify-center rounded-md hover:bg-hover", className)}
    >
      <Star
        size={17}
        strokeWidth={1.75}
        aria-hidden="true"
        className={optimistic ? "fill-warning text-warning" : "text-fg-3"}
      />
    </button>
  );
}
