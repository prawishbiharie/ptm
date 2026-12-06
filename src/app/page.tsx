import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { getHome } from "@/server/workspaces/get-home";
import { signOutAction } from "./(auth)/actions";

// Placeholder landing page until the app shell exists: proves sign-up and sign-in work end to end.
async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const home = await getHome(user);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-s0">
      <h1 className="text-xl font-medium text-fg">Welcome, {user.name}</h1>
      <p className="text-sm text-fg-2">
        {home.workspaceName} · {home.projectName}
      </p>
      <form action={signOutAction}>
        <Button type="submit">Sign out</Button>
      </form>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}
