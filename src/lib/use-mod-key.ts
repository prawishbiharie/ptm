"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const isMac = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

/** The name of the key that goes with shortcuts like K or Enter: "⌘" on a Mac, "Ctrl" elsewhere (and while rendering on the server). */
export function useModKey() {
  return useSyncExternalStore(subscribe, isMac, () => false) ? "⌘" : "Ctrl";
}
