"use client";

import { useEffect } from "react";

/**
 * Renders nothing. Once the page is up and the browser has nothing else to do, it fetches the code of the task editor
 * (description and comments, about 150 KB compressed) so that opening a task finds it ready. It is not part of the page's
 * first load. Skipped on a data-saver connection.
 */
export function EditorPreload() {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const load = () => {
      void import("@/features/tasks/description-field");
      void import("@/features/tasks/comments-section");
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(load, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(load, 2000);
    return () => clearTimeout(id);
  }, []);
  return null;
}
