"use client";

import { useEffect } from "react";
import { visitProjectAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** Renders nothing; tells the server this project was opened so it shows up under Recent. */
export function VisitTracker({ uuid }: { uuid: string }) {
  useEffect(() => {
    void safe(visitProjectAction)(uuid);
  }, [uuid]);
  return null;
}
