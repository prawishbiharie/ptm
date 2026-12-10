"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { TIME_ZONE_COOKIE } from "@/lib/dates";
import { safe } from "@/lib/safe-action";
import { saveTimeZoneAction } from "./actions";

/**
 * Renders nothing. Tells the server which time zone this browser is in, in a cookie, so that "today" in server-rendered
 * pages (the first paint, the overdue count) is the same day the browser sees. When the zone is new or changed (a first
 * visit, travel), the pages are fetched again once. The zone is also saved on the account (`stored` is what it holds now),
 * for dates the server works out without a browser, such as emails.
 */
export function TimeZoneSync({ stored }: { stored: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone) return;
    if (zone !== stored) void safe(saveTimeZoneAction)(zone);
    const saved = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${TIME_ZONE_COOKIE}=`))
      ?.slice(TIME_ZONE_COOKIE.length + 1);
    if (saved && decodeURIComponent(saved) === zone) return;
    document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [router, stored]);
  return null;
}
