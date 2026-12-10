import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { setRequestUser } from "@/server/db/scope";

export type CurrentUser = {
  /** Internal id: for server code and joins only, never sent to the browser. */
  id: number;
  /** Public id. */
  uuid: string;
  name: string;
  email: string;
  emailVerified: boolean;
  /** IANA zone the browser last reported, or null (see TimeZoneSync). */
  timeZone: string | null;
};

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const id = Number(session.user.id);
  const [row] = await db
    .select({ id: users.id, uuid: users.uuid, name: users.name, email: users.email, emailVerified: users.emailVerified, timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, id));
  if (!row) return null;
  await setRequestUser(row.id);
  return row;
});

/** The signed-in user, or a redirect to the sign-in page. Use at the top of every private page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}
