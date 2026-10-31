/**
 * `/sin-acceso` — adonde va una cuenta con sesión que NO es de entrenador
 * (un atleta: no tiene fila en `profiles`) cuando entra en la app del
 * entrenador. La manda aquí `requireCoachPage` (`lib/auth.ts`), desde el
 * layout de `(app)` y desde cada página.
 *
 * Vive en la raíz y no en `(app)` ni en `(auth)` a propósito: `(app)` la
 * volvería a mandar aquí y `(auth)` manda a `/dashboard` a quien tiene
 * sesión; cualquiera de los dos haría un bucle.
 */
import { redirect } from "next/navigation";

import { NexoLogo } from "@/components/brand/nexo-logo";
import { APP_ATLETA } from "@/supabase/functions/acceso-atleta/acceso";
import { esRolDeEntrenador, getCurrentProfile, getCurrentUser } from "@/lib/auth";

export default async function SinAccesoPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const profile = await getCurrentProfile();
  if (esRolDeEntrenador(profile?.role)) redirect("/dashboard");

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <NexoLogo size={32} />
      <div className="flex max-w-md flex-col gap-2">
        <h1 className="text-xl font-semibold">Esta es la app del entrenador</h1>
        <p className="text-sm text-muted-foreground">
          Tu cuenta no es de entrenador. Tus entrenos están en la app del
          atleta.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <a
          href={APP_ATLETA}
          className="touch-target rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Ir a la app del atleta
        </a>
        {/* `/logout` acepta POST (route handler de `(auth)`), sin JS. */}
        <form method="POST" action="/logout">
          <button
            type="submit"
            className="touch-target rounded-md border px-4 py-2 text-sm font-medium"
          >
            Cerrar sesión
          </button>
        </form>
      </div>
    </main>
  );
}
