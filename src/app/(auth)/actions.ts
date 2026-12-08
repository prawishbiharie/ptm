"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { auth } from "@/server/auth";
import { rateLimit } from "@/server/auth/rate-limit";
import { createWorkspace } from "@/server/workspaces/create-workspace";

export type FormState = {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "email" | "password", string>>;
  values?: { name?: string; email?: string };
};

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(254));

const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80, "Use 80 characters or fewer"),
  email,
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use 128 characters or fewer"),
});

const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

function fieldErrors(error: z.ZodError): FormState["fieldErrors"] {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0]);
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}

async function clientKey() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "local";
}

export async function signUpAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const raw = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  const parsed = signUpSchema.safeParse({ ...raw, password: String(formData.get("password") ?? "") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: raw };

  if (!rateLimit(`signup:${await clientKey()}`, { max: 10, windowMs: 60 * 60 * 1000 })) {
    return { error: "Too many attempts. Try again later.", values: raw };
  }

  try {
    // The request headers let Better Auth record the browser and address of the session (shown on the Account page).
    const result = await auth.api.signUpEmail({ body: parsed.data, headers: await headers() });
    const userId = Number(result.user.id);
    await createWorkspace({ userId, name: `${parsed.data.name}'s workspace` });
  } catch (error) {
    if (error instanceof APIError) {
      const exists = /exist/i.test(error.message);
      return {
        error: exists ? "An account with this email already exists. Sign in instead." : "Could not create your account. Check your details and try again.",
        values: raw,
      };
    }
    throw error;
  }
  redirect(safeNext(formData.get("next")));
}

export async function signInAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const raw = { email: String(formData.get("email") ?? "") };
  const parsed = signInSchema.safeParse({ ...raw, password: String(formData.get("password") ?? "") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: raw };

  if (!rateLimit(`signin:${await clientKey()}:${parsed.data.email}`, { max: 10, windowMs: 15 * 60 * 1000 })) {
    return { error: "Too many attempts. Try again in a few minutes.", values: raw };
  }

  try {
    await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) return { error: "Incorrect email or password.", values: raw };
    throw error;
  }
  redirect(safeNext(formData.get("next")));
}

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}
