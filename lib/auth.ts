/**
 * Sesión del lado servidor: usuario actual, su perfil y `requireUser`
 * (redirige a `/login` si no hay sesión). Memoizado por request con
 * `React.cache`.
 *
 * Lo llaman, entre muchos, `lib/athletes/current-athlete.ts` y
 * `lib/athletes/field-actions.ts`.
 */
import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";

/** Las columnas del perfil que se leen aquí (no la fila entera). */
type Profile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "id" | "display_name" | "role" | "voice_provider" | "created_at"
>;

/**
 * Returns the currently authenticated Supabase user, or `null` if there is no
 * active session.
 *
 * Memoizado con `React.cache` para evitar múltiples llamadas a
 * `auth.getUser()` por request. Cada llamada hace una RPC a Supabase Auth,
 * así que deduplicar entre layout + página + componentes server ahorra
 * fácilmente 100-300ms en el TTFB.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Returns the profile row for the currently authenticated user, or `null` if
 * there is no active session or the profile row is missing.
 *
 * También memoizado: reusa el `getCurrentUser` cacheado, así que la RPC de
 * auth no se repite y la query a `profiles` se deduplica por request.
 */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, role, voice_provider, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[getCurrentProfile]", error);
    return null;
  }

  return data;
});

/**
 * Ensures there is an authenticated user; otherwise redirects to `/login`.
 */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
