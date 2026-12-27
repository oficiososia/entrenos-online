import { cookies } from "next/headers";
import dynamic from "next/dynamic";

import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";
import { leerAvisoDeImportacion } from "@/lib/intervals/estado-de-la-traida-queries";
import { leerPendientes } from "@/lib/preparacion-carrera/motor/queries";
import { createClient } from "@/lib/supabase/server";
import {
  COOKIE_LATERAL,
  leerEstadoLateral,
} from "@/components/layout/lateral-estado";

const CommandPalette = dynamic(
  () => import("@/components/layout/command-palette"),
);

/**
 * Con Cache Components, Next avisa (en desarrollo) de que esta ruta «bloquea»:
 * la sesión (`requireCoachPage` → `supabase.auth.getClaims()`, lib/auth.ts) se lee
 * al pedir la página, fuera de un `<Suspense>`, y la ruta no tiene cascarón
 * estático. Aquí es a propósito: TODA la app del entrenador exige sesión y rol
 * antes de pintar nada (auditoría oct-2026, A3), y el HTML con sus datos nunca
 * se sirve prerrenderizado. Es la opción [block] del propio aviso
 * (docs de Next, «Instant navigation → Opting out»): no cambia lo que se
 * renderiza, solo deja de exigir un cascarón estático que esta app no tiene
 * ni quiere. Meter la sesión tras un `<Suspense>` en cada página sería otra
 * migración (parpadeo del lateral, fallbacks por ruta) sin ganancia aquí.
 */
export const instant = false;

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
  // El contador de «Competiciones» (D10): lo que espera al entrenador. Sin la
  // migración del motor o si falla la lectura, sin número (nunca rompe la app).
  // El de «Ajustes»: los atletas de los que no entran actividades (el mismo
  // aviso de Inicio, y se va con él si lo oculta).
  const [pendientes, importacion] = await Promise.all([
    createClient().then(leerPendientes).catch(() => null),
    leerAvisoDeImportacion().catch(() => null),
  ]);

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
        contadores={{
          ...(pendientes ? { "/competiciones": pendientes } : {}),
          ...(importacion ? { "/settings": importacion.atletas } : {}),
        }}
      >
        {children}
      </AppShell>

      <CommandPalette />
    </div>
  );
}
