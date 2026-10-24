import "server-only";

/**
 * El cliente de Supabase con el JWT de OTRA app (clave anon + `Authorization:
 * Bearer <jwt>`), para las rutas que llama la app del atleta
 * (`app/api/atleta/publicar/route.ts`). Toda consulta pasa por la RLS como ese
 * usuario: no es un cliente de servicio y no puede serlo
 * (`no-service-role-in-runtime.test.ts`).
 *
 * `usuarioDelJwt` comprueba el token contra Supabase Auth (firma y caducidad):
 * sin eso, la RLS ya rechazaría un JWT falso, pero no sabríamos QUIÉN pide.
 */
import { createClient as crear, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

export function clienteConJwt(jwt: string): SupabaseClient<Database> {
  return crear<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** El id del usuario del JWT, o `null` si no es válido. Nunca lanza. */
export async function usuarioDelJwt(cliente: SupabaseClient, jwt: string): Promise<string | null> {
  try {
    const { data, error } = await cliente.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

/** `Authorization: Bearer xxx` → `xxx`; cualquier otra cosa → `null`. */
export function bearerDe(cabecera: string | null): string | null {
  const m = /^\s*Bearer\s+(\S+)\s*$/i.exec(cabecera ?? "");
  return m ? m[1] : null;
}
