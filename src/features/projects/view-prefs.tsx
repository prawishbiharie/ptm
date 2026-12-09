"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ViewPrefs } from "@/lib/view-prefs";
import { saveViewPrefsAction } from "./actions";
import { safe } from "@/lib/safe-action";

type Value = {
  prefs: ViewPrefs;
  /** Changes some of the choices at once and remembers them for this member and project. */
  update: (patch: Partial<ViewPrefs>) => void;
};

const Context = createContext<Value | null>(null);

/**
 * Holds one project's filters, grouping and display choices for the header controls and the views.
 * The views filter in the browser (they already have every task), so a change shows at once; saving
 * runs in the background and the last change wins.
 */
export function ViewPrefsProvider({
  projectUuid,
  initial,
  children,
}: {
  projectUuid: string;
  initial: ViewPrefs;
  children: React.ReactNode;
}) {
  const [prefs, setPrefs] = useState(initial);

  const update = useCallback(
    (patch: Partial<ViewPrefs>) => {
      const next = { ...prefs, ...patch };
      setPrefs(next);
      void safe(saveViewPrefsAction)(projectUuid, next);
    },
    [prefs, projectUuid],
  );

  const value = useMemo(() => ({ prefs, update }), [prefs, update]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useViewPrefs(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useViewPrefs needs a ViewPrefsProvider above it.");
  return value;
}
