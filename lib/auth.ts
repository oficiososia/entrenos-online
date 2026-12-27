/**
 * Sesión del lado servidor: usuario actual, su perfil, `requireUser`
 * (redirige a `/login` si no hay sesión) y las puertas del ENTRENADOR
 * (`requireCoach`, `requireCoachPage`, `getCurrentCoach`, `coachDeLaRuta`).
 * Memoizado por request con `React.cache`. La sesión se lee del JWT
 * verificado en local (`getClaims`, sin viaje al servidor de Auth; 14-nov-2026).
 *
 * Quién es entrenador: una cuenta con fila en `profiles` y rol
 * coach/admin/prueba. Los atletas NO tienen fila en `profiles` (el trigger
 * `handle_new_user` los vincula a su ficha y no crea perfil), así que con
 * solo `requireUser` un atleta podía llamar a cualquier acción o ruta del
 * entrenador (auditoría oct-2026, A3).
 *
 * Lo llaman todas las acciones, páginas y rutas `/api` del entrenador, y
 * `lib/athletes/current-athlete.ts` y `lib/athletes/field-actions.ts` (que
 * también usa el atleta en `/perfil`, por eso siguen con `requireUser` /
 * `getCurrentUser`).
 */
import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { JwtPayload, User } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";

/** Las columnas del perfil que se leen aquí (no la fila entera). */
type Profile = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "id" | "display_name" | "role" | "voice_provider" | "created_at"
>;

/**
 * El usuario de un JWT YA VERIFICADO (`getClaims`): id, correo, teléfono,
 * metadatos y rol, que van en el token. `created_at` no viaja en el JWT y sale
 * vacío (nadie lo lee de aquí). `null` si no hay `sub`. Pura.
 */
export function usuarioDeLosClaims(claims: JwtPayload | null | undefined): User | null {
  if (!claims || typeof claims.sub !== "string" || claims.sub === "") return null;
  const aud = Array.isArray(claims.aud) ? (claims.aud[0] ?? "") : (claims.aud ?? "");
  return {
    id: claims.sub,
    aud,
    role: typeof claims.role === "string" ? claims.role : undefined,
    email: claims.email,
    phone: claims.phone,
    is_anonymous: claims.is_anonymous,
    app_metadata: claims.app_metadata ?? {},
    user_metadata: claims.user_metadata ?? {},
    created_at: "",
  };
}

/**
 * El usuario autenticado, o `null` si no hay sesión. Memoizado por request
 * (`React.cache`): layout, página y componentes server lo comparten.
 *
 * SIN VIAJE AL SERVIDOR DE AUTH (14-nov-2026, como Nexo): `getClaims()`
 * verifica la firma del JWT en local con la clave pública del proyecto (ES256;
 * el JWKS se cachea en memoria del proceso). Antes era `getUser()`: una
 * petición a Supabase Auth en CADA navegación y precarga. El token ya lo ha
 * refrescado el proxy (`lib/supabase/middleware.ts`). Contrapartida: una
 * sesión revocada en Auth vale hasta que caduca su JWT (≤ 1 h); la RLS sigue
 * mandando en cada consulta. Si la verificación local falla por lo que sea,
 * cae a `getUser()` como antes.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (!error) {
    if (!data) return null;
    const user = usuarioDeLosClaims(data.claims);
    if (user) return user;
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * El id del usuario autenticado, o null (`getCurrentUser` ya no pregunta al
 * servidor de Auth: esto es solo su `id`). Mismo nombre que en Nexo.
 */
export const getCurrentUserId = cache(async (): Promise<string | null> => (await getCurrentUser())?.id ?? null);

/**
 * Returns the profile row for the currently authenticated user, or `null` if
 * there is no active session or the profile row is missing.
 *
 * También memoizado: reusa el `getCurrentUser` cacheado (sin viaje a Auth) y
 * la query a `profiles` se deduplica por request.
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
 * ¿Es quien administra Nexo? Lo decide la base (`fn_es_super_admin`, tabla
 * `super_admins`, migración 20261220100000), no el rol de `profiles`. Si no se
 * puede saber, NO: lo que depende de esto se esconde.
 */
export const esSuperAdmin = cache(async (): Promise<boolean> => {
  if (!(await getCurrentUser())) return false;
  const { data, error } = await (await createClient()).rpc("fn_es_super_admin" as never);
  if (error) {
    console.error("[esSuperAdmin]", error.message);
    return false;
  }
  return (data as unknown) === true;
});

/**
 * Ensures there is an authenticated user; otherwise redirects to `/login`.
 */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Los roles de `profiles.role` que entran en la app del entrenador. */
export const ROLES_DE_ENTRENADOR = ["coach", "admin", "prueba"] as const;

export function esRolDeEntrenador(role: string | null | undefined): boolean {
  return (ROLES_DE_ENTRENADOR as readonly string[]).includes(role ?? "");
}

/**
 * Coach o admin: los dos roles que pueden gestionar el conocimiento y las
 * metodologías (el rol `prueba` entra en la app pero no ahí).
 */
export function esCoachOAdmin(role: string | null | undefined): boolean {
  return role === "coach" || role === "admin";
}

/** Adonde va una cuenta con sesión pero sin rol de entrenador (fuera de `(app)` y `(auth)`: sin bucles). */
export const RUTA_SIN_ACCESO = "/sin-acceso";

/** Lo que lanza `requireCoach` a una cuenta con sesión que no es de entrenador. */
export class SoloEntrenadorError extends Error {
  constructor() {
    super("Esta acción es solo para entrenadores.");
    this.name = "SoloEntrenadorError";
  }
}

/**
 * El usuario si es ENTRENADOR; `null` si no hay sesión o no tiene rol de
 * entrenador. Para las acciones que ya devolvían `{ ok: false }` sin sesión.
 */
export async function getCurrentCoach(): Promise<User | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const profile = await getCurrentProfile();
  return esRolDeEntrenador(profile?.role) ? user : null;
}

/**
 * Puerta de las SERVER ACTIONS del entrenador: sin sesión → `/login` (como
 * `requireUser`); con sesión pero sin rol de entrenador → LANZA
 * `SoloEntrenadorError` y la acción no hace nada.
 */
export async function requireCoach(): Promise<User> {
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!esRolDeEntrenador(profile?.role)) throw new SoloEntrenadorError();
  return user;
}

/**
 * Puerta de las PÁGINAS (y layouts) del entrenador: sin sesión → `/login`;
 * sin rol de entrenador → `/sin-acceso`, que no cuelga de `(app)` ni de
 * `(auth)` y por eso no hace bucle. Hace falta en cada página y no solo en el
 * layout: layout y página se renderizan en paralelo.
 */
export async function requireCoachPage(): Promise<User> {
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!esRolDeEntrenador(profile?.role)) redirect(RUTA_SIN_ACCESO);
  return user;
}

export type CoachDeLaRuta =
  | { user: User; respuesta: null }
  | { user: null; respuesta: Response };

/**
 * Puerta de las rutas `/api` del entrenador: devuelve el usuario o la
 * respuesta con la que cortar (401 sin sesión, 403 sin rol de entrenador).
 * Con `sinSesion: "login"` la falta de sesión redirige a `/login` como hacía
 * `requireUser` (el chat lo detecta así).
 */
export async function coachDeLaRuta(
  opciones: { sinSesion?: "401" | "login" } = {},
): Promise<CoachDeLaRuta> {
  const user = await getCurrentUser();
  if (!user) {
    if (opciones.sinSesion === "login") redirect("/login");
    return {
      user: null,
      respuesta: Response.json({ error: "No autenticado." }, { status: 401 }),
    };
  }
  const profile = await getCurrentProfile();
  if (!esRolDeEntrenador(profile?.role)) {
    return {
      user: null,
      respuesta: Response.json(
        { error: "Solo para entrenadores." },
        { status: 403 },
      ),
    };
  }
  return { user, respuesta: null };
}
