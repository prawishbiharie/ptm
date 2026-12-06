"use client";

import { useSyncExternalStore } from "react";
import { localToday } from "@/lib/dates";

const subscribeNever = () => () => {};

/** Today's date ("YYYY-MM-DD") in the browser's time zone; the server's date is used for the first paint. */
export function useToday(serverToday: string) {
  return useSyncExternalStore(subscribeNever, localToday, () => serverToday);
}
