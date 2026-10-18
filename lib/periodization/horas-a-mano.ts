/**
 * horas-a-mano.ts — LAS HORAS DE UNA SEMANA SUELTA puestas a mano por el
 * entrenador (18-oct-2026: «poder editar las horas de una semana suelta en el
 * mapa de temporada», tocando la celda «Horas»).
 *
 * Mandan sobre lo calculado (horas del bloque × fase × reparto × patrón,
 * descarga, ENTRADA y el recorte de las carreras): la semana tiene ESAS horas,
 * repartidas entre los deportes en la misma proporción que traía lo calculado
 * (`horasALaSemana`). El tipo de semana (C/I/D/E) no cambia: solo las horas.
 * Vaciar el campo vuelve a lo calculado.
 *
 * Se guardan en `microcycles.planned_hours_override` (migración
 * 20261018120000; lectura y escritura fail-soft en `horas-a-mano-queries.ts`).
 *
 * Lo usan el borrador del mapa (`mapa-temporada/borrador.ts`, su zod
 * `borrador-schema.ts`), el motor del mapa (`mapa-temporada/carga-prevista.ts`)
 * y el motor del plan que siembra horas y TSS (`seed-plan-volume-core.ts`,
 * `seed-target-tss-core.ts`). Puro: sin BD.
 */

/** Suelo y techo de las horas de una semana (los del CHECK de la columna). */
export const SUELO_HORAS_A_MANO = 0;
export const TECHO_HORAS_A_MANO = 40;

/** ¿Es un número de horas usable para una semana (finito, de 0 a 40)? */
export function esHorasAMano(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= SUELO_HORAS_A_MANO && v <= TECHO_HORAS_A_MANO;
}

/** Las horas tal como se guardan: a una décima (lo que enseña la celda). */
export function redondearHorasAMano(h: number): number {
  return Math.round(h * 10) / 10;
}

/** Lo leído de BD (numeric llega como texto o número) → horas, o null. */
export function horasAManoLeidas(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "string" ? Number(v) : v;
  return esHorasAMano(n) ? n : null;
}

/**
 * Las horas de cada deporte para que la semana sume `objetivo`: se escala lo
 * calculado en su misma proporción. Si lo calculado suma 0 (nada que escalar),
 * se reparte con `reparto` (fracciones, se normalizan); sin reparto, a partes
 * iguales.
 */
export function horasALaSemana<K extends string>(
  calculado: Readonly<Record<K, number>>,
  objetivo: number,
  reparto?: Readonly<Partial<Record<K, number>>>,
): Record<K, number> {
  const claves = Object.keys(calculado) as K[];
  const out = { ...calculado } as Record<K, number>;
  const suma = claves.reduce((s, k) => s + Math.max(0, calculado[k] ?? 0), 0);
  if (suma > 0) {
    for (const k of claves) out[k] = (Math.max(0, calculado[k] ?? 0) / suma) * objetivo;
    return out;
  }
  const pesos = claves.map((k) => Math.max(0, reparto?.[k] ?? 0));
  const total = pesos.reduce((s, p) => s + p, 0);
  claves.forEach((k, i) => {
    out[k] = total > 0 ? (pesos[i]! / total) * objetivo : objetivo / Math.max(1, claves.length);
  });
  return out;
}
