import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { ACTIVE_WORKSPACE_COOKIE, listUserWorkspaces } from "@/server/workspaces/context";

/** Only a project address of this site (optionally with `view` and `task`) may be the place to continue to. */
const nextPath = z.string().regex(/^\/projects\/[0-9a-f-]{36}(\?[A-Za-z0-9=&_-]{0,120})?$/i);

/**
 * Makes one of the member's Workspaces the active one, then continues to a project page. A project
 * page uses this when the project belongs to a different Workspace than the one the sidebar shows.
 * It only switches to a Workspace the member belongs to, and only continues to a project address.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  const to = request.nextUrl.searchParams.get("to");
  const next = nextPath.safeParse(request.nextUrl.searchParams.get("next"));
  const target = (await listUserWorkspaces(user.id)).find((w) => w.uuid === to);
  if (!target || !next.success) return NextResponse.redirect(new URL("/", request.url));

  const response = NextResponse.redirect(new URL(next.data, request.url));
  response.cookies.set(ACTIVE_WORKSPACE_COOKIE, target.uuid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
