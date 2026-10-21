/**
 * Cliente de Supabase para el servidor, con la sesión del usuario en cookies.
 * Lo usan, entre muchos, `lib/auth.ts` y `app/api/library/tags/route.ts`.
 */
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { fetchConTiempos } from "./tiempos";

/**
 * ESTE es el único cliente de Supabase del runtime (`app/` y `lib/`).
 *
 * Usa la anon key + la sesión del usuario en cookies, así que TODA consulta pasa
 * por RLS. No hay cliente service_role: `lib/supabase/admin.ts` se borró en
 * 56b327a y `SUPABASE_SERVICE_ROLE_KEY` NO está configurada en Vercel a
 * propósito — construir un cliente con ella lanza "supabaseKey is required" en
 * producción (pasó en /knowledge, ver
 * lib/supabase/no-service-role-in-runtime.test.ts, que ahora lo impide).
 *
 * ¿Necesitas hacer algo que la RLS no permite? Dos caminos, en este orden:
 *   1. Escribe la policy que falta (el caso normal cuando es un catálogo global
 *      que gestiona el coach) — ej.
 *      supabase/migrations/20260723120000_knowledge_methodology_coach_writes_rls.sql
 *   2. Si de verdad hay que saltarse la RLS de forma acotada, una función
 *      SECURITY DEFINER que valide la propiedad en SQL — ej.
 *      supabase/migrations/20260616120000_seed_microcycle_plan_volume_rpc.sql
 * Nunca una clave de servicio.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Medidor opcional (`PERF_SUPABASE=1`); sin él, `undefined` = el fetch de siempre.
      global: { fetch: fetchConTiempos() },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // setAll called from a Server Component — session refresh is
            // handled by middleware, so this can be safely ignored.
          }
        },
      },
    },
  );
}
