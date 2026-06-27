/**
 * Shim de `@/lib/supabase/server` para los scripts de eval.
 *
 * El createClient real usa `cookies()` de next/headers, que no existe fuera de
 * un request scope (los scripts revientan con "cookies was called outside a
 * request scope"). Aquí devolvemos un cliente service-role equivalente para que
 * el código que depende de `@/lib/supabase/server` (p.ej. searchKnowledge / RAG)
 * funcione en los evals. Solo se usa vía paths del tsconfig del eval.
 */
import { createClient as createSb } from "@supabase/supabase-js";

export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Shim eval: faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  return createSb(url, key, { auth: { persistSession: false } });
}
