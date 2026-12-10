import "server-only";
import { cookies } from "next/headers";
import { TIME_ZONE_COOKIE, todayIn } from "@/lib/dates";
import { getCurrentUser } from "@/server/auth/session";

/**
 * Today's date ("YYYY-MM-DD") where this person is, from the time zone their browser reported (see TimeZoneSync).
 * Before the browser has reported one it is the UTC date. The browser still works out its own date after the first
 * paint (useToday), so this only has to agree with it for the server-rendered numbers, such as the overdue count.
 */
export async function getToday() {
  // A new browser has no cookie yet: the zone saved on the account is the next best guess.
  return todayIn((await cookies()).get(TIME_ZONE_COOKIE)?.value ?? (await getCurrentUser())?.timeZone ?? undefined);
}
