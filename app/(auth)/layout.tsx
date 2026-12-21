import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SanitizeUrlEffect } from "@/components/auth/sanitize-url-effect";
import { LogoTritones, PieByNexo } from "@/components/brand/logo-tritones";
import { EnlacesLegales } from "@/components/legal/enlaces-legales";

/**
 * Lee la sesión al pedir la página (para mandar a /dashboard a quien ya la
 * tiene), fuera de un `<Suspense>`: es la misma opción [block] del aviso de
 * Cache Components que `app/(app)/layout.tsx` (ver su comentario).
 */
export const instant = false;

/**
 * EL MARCO DEL ACCESO (rediseño Tritones «by Nexo», 21-dic-2026): arriba la
 * franja con el degradado de marca y el logo en blanco; la tarjeta de cada
 * página (`PanelDeAcceso`) se monta a caballo de la franja y el fondo gris,
 * así el desenfoque deja ver el degradado. «by Nexo» va en el pie.
 */
export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <div className="relative isolate flex min-h-svh flex-1 flex-col overflow-hidden bg-background">
      <SanitizeUrlEffect />

      {/* La franja de marca. Decorativa: el texto que va encima es blanco
          (el punto más claro del degradado da 4,87:1). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[clamp(300px,46svh,440px)] rounded-b-[40px] shadow-cabecera [background:var(--cabecera-marca)]"
      >
        <div className="absolute inset-0 rounded-b-[40px] [background:radial-gradient(60%_80%_at_10%_110%,rgb(127_224_214/0.18),transparent_70%)]" />
      </div>

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 pt-5 sm:px-8 sm:pt-7">
        <Link
          href="/"
          aria-label="Tritones Rioja, portada"
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <LogoTritones alto={40} tono="sobre-oscuro" />
        </Link>
        <ThemeToggle className="size-11 rounded-full border-white/30 bg-[var(--cabecera-boton)] text-white hover:bg-[rgb(15_46_44/0.45)] hover:text-white focus-visible:outline-white dark:border-white/30 dark:bg-[var(--cabecera-boton)]" />
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pt-[clamp(28px,9svh,88px)] pb-10">
        {children}
      </main>

      {/* Privacidad · Términos · Aviso legal (auditoría 10-nov-2026, R-08). */}
      <footer className="flex flex-col items-center gap-0.5 px-6 pb-5 text-center text-[13px] text-muted-foreground">
        <EnlacesLegales />
        <span>&copy; 2026 Entrenos Online</span>
        <PieByNexo className="px-0 pt-2 pb-0 text-[13px] text-muted-foreground" />
      </footer>
    </div>
  );
}
