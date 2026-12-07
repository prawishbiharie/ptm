"use client";

import { createContext, useContext } from "react";

const UnreadContext = createContext(0);

/**
 * Tells the buttons that open a hidden sidebar (the phone's menu button, and the show-sidebar button
 * on a wider screen) how many notifications are unread, so they can show a dot: the bell lives
 * inside the sidebar, which is out of sight there.
 */
export function UnreadProvider({ count, children }: { count: number; children: React.ReactNode }) {
  return <UnreadContext.Provider value={count}>{children}</UnreadContext.Provider>;
}

export function useUnreadCount() {
  return useContext(UnreadContext);
}
