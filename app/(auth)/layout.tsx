import { redirect } from "next/navigation";
import { Dumbbell } from "lucide-react";

import { getCurrentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SanitizeUrlEffect } from "@/components/auth/sanitize-url-effect";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <div className="flex min-h-svh flex-1 flex-col bg-background">
      <SanitizeUrlEffect />
      <header className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-2 text-foreground">
          <Dumbbell className="size-5 text-primary" aria-hidden />
          <span className="font-semibold tracking-tight">
            Entrenos Online
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-8">
        {children}
      </main>

      <footer className="px-6 py-4 text-center text-xs text-muted-foreground">
        &copy; 2026 Entrenos Online
      </footer>
    </div>
  );
}
