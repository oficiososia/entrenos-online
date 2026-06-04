import { redirect } from "next/navigation";
import dynamic from "next/dynamic";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";

const CommandPalette = dynamic(
  () => import("@/components/layout/command-palette"),
);

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const profile = await getCurrentProfile();
  const displayName =
    profile?.display_name?.trim() ||
    user.email?.split("@")[0] ||
    "Coach";
  const email = user.email ?? "";

  return (
    <div className="flex min-h-svh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:text-foreground focus:px-3 focus:py-2 focus:rounded-md focus:ring-2 focus:ring-ring"
      >
        Ir al contenido
      </a>

      <Sidebar displayName={displayName} email={email} />

      <div className="flex flex-1 flex-col lg:pl-[var(--sidebar-width)]">
        <Header displayName={displayName} email={email} />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
      </div>

      <CommandPalette />
    </div>
  );
}
