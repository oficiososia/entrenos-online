/**
 * cascaron-del-entrenador.tsx — EL CASCARÓN de la app del entrenador: el
 * enlace «Ir al contenido», el lateral con su estado guardado, el contador de
 * «Competiciones» y la paleta de órdenes, alrededor de la pantalla.
 *
 * Una sola pieza para los dos sitios que lo pintan:
 *   · `app/(app)/layout.tsx`, detrás de `requireCoachPage` (toda la app);
 *   · `app/not-found.tsx`, el 404 de una URL que no existe, si quien la pide
 *     es entrenador. El 404 vive en la raíz y no en un catch-all de `(app)`
 *     porque así responde HTTP 404 de verdad: un `notFound()` lanzado dentro
 *     de `(app)` llegaba con la respuesta ya empezada (el layout espera a la
 *     sesión bajo el `<Suspense>` raíz) y salía con 200 (auditoría 13-dic,
 *     #21; docs de Next, `loading.md` § Status codes).
 *
 * No comprueba el rol: lo hace quien lo monta.
 */

import { cookies } from "next/headers";
import dynamic from "next/dynamic";
import type { User } from "@supabase/supabase-js";

import { getCurrentProfile } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";
import { leerPendientes } from "@/lib/preparacion-carrera/motor/queries";
import { createClient } from "@/lib/supabase/server";
import { registrarError } from "@/lib/errores-registro";
import { COOKIE_LATERAL, leerEstadoLateral } from "@/components/layout/lateral-estado";

const CommandPalette = dynamic(() => import("@/components/layout/command-palette"));

export async function CascaronDelEntrenador({
  user,
  children,
}: {
  user: User;
  children: React.ReactNode;
}) {
  // `getCurrentUser`/`getCurrentProfile` están memoizados por request.
  const profile = await getCurrentProfile();

  const displayName = profile?.display_name?.trim() || user.email?.split("@")[0] || "Coach";
  const email = user.email ?? "";
  // Plegado/desplegado del lateral tal como lo dejó el entrenador: leído aquí
  // para que el primer HTML ya salga así (ver lateral-estado.ts).
  const estadoLateral = leerEstadoLateral((await cookies()).get(COOKIE_LATERAL)?.value);
  // El contador de «Competiciones» (D10): lo que espera al entrenador. Sin la
  // migración del motor o si falla la lectura, sin número (nunca rompe la app).
  // Un contador que calla no es un cero: el fallo se registra (auditoría 02 M4).
  const pendientes = await leerPendientes(await createClient()).catch((err: unknown) => {
    registrarError("layout.pendientes_de_competiciones", err, { userId: user.id });
    return null;
  });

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
        contadores={pendientes ? { "/competiciones": pendientes } : {}}
      >
        {children}
      </AppShell>

      <CommandPalette />
    </div>
  );
}
