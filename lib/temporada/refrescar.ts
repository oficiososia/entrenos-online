/**
 * lib/temporada/refrescar.ts — REFRESCAR LA TEMPORADA: el único sitio que sabe
 * en qué pantallas se ve un plan (sus bloques, sus semanas y sus sesiones).
 *
 * Desde que no hay pantalla de plan (`/periodization/[id]` se borró el
 * 20-dic-2026) un plan se ve donde vive su dueño, y ese dueño puede ser un
 * atleta o un grupo cuyo cambio llega a varios atletas. Por eso se refresca por
 * PATRÓN de ruta y no por id: quien escribe conoce el plan, no su dueño.
 *
 * Lo llaman las server actions que escriben en un plan (`app/(app)/periodization/`,
 * `app/(app)/athletes/`, `app/(app)/sessions/`) y `lib/athletes/field-actions.ts`.
 * Solo vale dentro de una server action o un route handler (`revalidatePath`).
 * Lo prueba `refrescar.test.ts`, que además vigila que cada ruta exista.
 */

import { revalidatePath } from "next/cache";

/** Las pantallas donde se ve un plan. */
export const PANTALLAS_DE_LA_TEMPORADA = [
  "/temporada/atleta/[id]",
  "/temporada/grupo/[id]",
  "/athletes/[id]/temporada",
  "/athletes/[id]/temporada/reserva",
  "/athletes/grupos/[id]",
  "/athletes/grupos/[id]/temporada",
  // La temporada del equipo es una vista de la lista (`/athletes?vista=temporada`).
  "/athletes",
] as const;

/** Tras escribir en un plan: que todas sus pantallas se vuelvan a leer. */
export function refrescarTemporada(): void {
  for (const ruta of PANTALLAS_DE_LA_TEMPORADA) revalidatePath(ruta, "page");
}
