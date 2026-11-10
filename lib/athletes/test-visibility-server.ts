import "server-only";

/**
 * Lee si hay que enseñar los atletas de prueba: la URL (`?testAthletes=…`) y,
 * si no lo dice, la cookie que recuerda el interruptor. La regla está en
 * `resolveIncludeTestAthletes` (test-visibility.ts, puro); aquí solo se toca
 * `cookies()`. Lo llaman Inicio, Atletas, Mensajes y Comparar planes.
 */

import { cookies } from "next/headers";

import {
  resolveIncludeTestAthletes,
  TEST_ATHLETES_COOKIE,
  type TestVisibilitySearchParams,
} from "@/lib/athletes/test-visibility";

export async function leerIncluirAtletasDePrueba(
  raw: TestVisibilitySearchParams = {},
): Promise<boolean> {
  const store = await cookies();
  return resolveIncludeTestAthletes(raw, store.get(TEST_ATHLETES_COOKIE)?.value);
}
