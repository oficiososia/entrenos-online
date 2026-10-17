/**
 * piscina-natacion.ts — LA PISCINA (25 o 50 m) en la que se planifica la
 * natación de un ATLETA o de un GRUPO. Puro: sin BD.
 *
 * Decisión del entrenador (17-oct-2026): «en natación se mide por volumen de
 * metros, y hay que tener en cuenta para qué piscina se planifica, de 25 o
 * 50». Mismo patrón que la técnica guardada (`tecnica-natacion.ts`): columna
 * `pool_length_m` (smallint, 25 | 50 | NULL) en `athletes` y `athlete_groups`,
 * migración 20261017230000_piscina_natacion. NULL = no dicha: 25, como hasta hoy.
 *
 * La regla de qué piscina manda (`piscinaQueManda`): lo dicho en el pedido
 * («piscina 50», «en 50») sobre lo guardado; sin nada, `null` (quien la use
 * cae en 25). El EFECTO no vive aquí: las distancias de 50 en 50 salen de
 * `pasoDePiscina` / `redondearAPiscina` (`lib/workouts/grano.ts`).
 *
 * Quién lo usa: `piscina-natacion-queries.ts` (leer y guardar, fail-soft),
 * «Pide un entreno» (`app/(app)/library/pedido-actions.ts` → `pedir.ts`),
 * Swim Pro (`lib/ai/swim-tools.ts`) y la tarjeta de natación
 * (`components/athletes/tecnica-natacion-card.tsx`).
 */

export type Piscina = 25 | 50;

/** Las dos piscinas, en el orden de los chips. */
export const PISCINAS: readonly Piscina[] = [25, 50];

/** La migración que añade la columna (el aviso de la ficha la nombra). */
export const MIGRACION_PISCINA = "20261017230000_piscina_natacion";

/** La piscina si no se ha dicho ninguna (la de siempre). */
export const PISCINA_POR_DEFECTO: Piscina = 25;

export function esPiscina(v: unknown): v is Piscina {
  return v === 25 || v === 50;
}

/** Lo guardado en la columna; cualquier otra cosa es `null` (no rompe la ficha). */
export function leerPiscina(raw: unknown): Piscina | null {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return esPiscina(n) ? n : null;
}

export type PiscinaParaGuardar = { ok: true; valor: Piscina | null } | { ok: false; error: string };

/** Valida lo que llega de la pantalla: 25, 50 o `null` (borra). */
export function piscinaParaGuardar(entrada: unknown): PiscinaParaGuardar {
  if (entrada == null) return { ok: true, valor: null };
  if (esPiscina(entrada)) return { ok: true, valor: entrada };
  return { ok: false, error: `La piscina es de 25 o de 50 m, no «${String(entrada)}».` };
}

/** Lo dicho en el pedido manda sobre lo guardado. `null` = ninguna (25). */
export function piscinaQueManda(dicha: Piscina | null | undefined, guardada: Piscina | null | undefined): Piscina | null {
  return dicha ?? guardada ?? null;
}
