import "server-only";

/**
 * El cliente de Supabase SIN sesión (clave anon, sin cookies), para lo que
 * corre sin usuario: el cron y el webhook de intervals.icu
 * (`lib/intervals/traida-automatica.ts`). Por la RLS no puede leer ni escribir
 * ninguna tabla: SOLO sirve para llamar a RPC SECURITY DEFINER que validan un
 * secreto (`icu_traida_*`). NO es un cliente de servicio, y no debe serlo
 * (`no-service-role-in-runtime.test.ts`).
 */
import { createClient as crear } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

export function clienteSinSesion() {
  return crear<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
