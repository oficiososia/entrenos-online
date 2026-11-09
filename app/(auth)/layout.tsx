import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SanitizeUrlEffect } from "@/components/auth/sanitize-url-effect";
import { NexoLogo } from "@/components/brand/nexo-logo";

/**
 * Lee la sesión al pedir la página (para mandar a /dashboard a quien ya la
 * tiene), fuera de un `<Suspense>`: es la misma opción [block] del aviso de
 * Cache Components que `app/(app)/layout.tsx` (ver su comentario).
 */
export const instant = false;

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
        <NexoLogo size={22} />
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
