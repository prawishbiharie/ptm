import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

export type CurrentUser = {
  /** Internal id: for server code and joins only, never sent to the browser. */
  id: number;
  /** Public id. */
  uuid: string;
  name: string;
  email: string;
};

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  const id = Number(session.user.id);
  const [row] = await db
    .select({ id: users.id, uuid: users.uuid, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, id));
  return row ?? null;
});
