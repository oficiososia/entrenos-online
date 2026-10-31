import { cookies } from "next/headers";
import dynamic from "next/dynamic";

import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";
import {
  COOKIE_LATERAL,
  leerEstadoLateral,
} from "@/components/layout/lateral-estado";

const CommandPalette = dynamic(
  () => import("@/components/layout/command-palette"),
);

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // La app del entrenador es SOLO del entrenador (auditoría oct-2026, A3):
  // sin sesión → /login; con sesión pero sin rol coach/admin/prueba (un
  // atleta: no tiene fila en `profiles`) → /sin-acceso, que vive fuera de
  // `(app)` y de `(auth)` y por eso no hace bucle. Antes se pintaba un aviso y
  // se dejaba pasar. No basta con el layout: cada página y cada acción hace su
  // propia comprobación (`requireCoachPage` / `requireCoach`), porque layout y
  // página se renderizan en paralelo y las acciones no pasan por aquí.
  // `getCurrentUser`/`getCurrentProfile` están memoizados por request.
  const user = await requireCoachPage();
  const profile = await getCurrentProfile();

  const displayName =
    profile?.display_name?.trim() ||
    user.email?.split("@")[0] ||
    "Coach";
  const email = user.email ?? "";
  // Plegado/desplegado del lateral tal como lo dejó el entrenador: leído aquí
  // para que el primer HTML ya salga así (ver lateral-estado.ts).
  const estadoLateral = leerEstadoLateral(
    (await cookies()).get(COOKIE_LATERAL)?.value,
  );

  return (
    <div className="flex min-h-svh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:text-foreground focus:px-3 focus:py-2 focus:rounded-md focus:ring-2 focus:ring-ring"
      >
        Ir al contenido
      </a>

      <AppShell
        displayName={displayName}
        email={email}
        role={profile?.role}
        estadoLateral={estadoLateral}
      >
        {children}
      </AppShell>

      <CommandPalette />
    </div>
  );
}
