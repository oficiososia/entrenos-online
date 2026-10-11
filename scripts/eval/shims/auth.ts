/**
 * Shim de `@/lib/auth` para los arneses de eval que llaman a una SERVER ACTION
 * de verdad (p.ej. `proponerMatrizCelda`).
 *
 * El `requireUser` real usa `cookies()` vía `@/lib/supabase/server` y
 * `redirect()` de next/navigation: fuera de un request scope revienta. Aquí se
 * devuelve el usuario del ENTRENADOR, que es con cuya sesión se mira el
 * catálogo en la aplicación.
 *
 * Solo se usa vía los `paths` de `scripts/eval/tsconfig.v2.json` (el de `npm run salud`). NO
 * sustituye ninguna comprobación de dominio: la acción sigue resolviendo la
 * coordenada, la visibilidad y el techo contra la base real.
 */
import type { User } from "@supabase/supabase-js";

/** El entrenador. Mismo id que usan los arneses para registrar el coste de IA. */
export const COACH_USER_ID = "9388b85d-83e4-49c9-8627-af64c789cb37";

const COACH = { id: COACH_USER_ID } as unknown as User;

export async function getCurrentUser(): Promise<User | null> {
  return COACH;
}

export async function requireUser(): Promise<User> {
  return COACH;
}

export async function getCurrentProfile(): Promise<unknown | null> {
  return { id: COACH_USER_ID, role: "coach" };
}

export async function requireProfile(): Promise<unknown> {
  return { id: COACH_USER_ID, role: "coach" };
}
