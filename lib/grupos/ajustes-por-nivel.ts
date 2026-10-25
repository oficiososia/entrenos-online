/**
 * ajustes-por-nivel.ts — LO QUE EL ENTRENADOR CORRIGE A UN NIVEL CONCRETO en
 * un hueco del plan del grupo (25-oct-2026: «que pueda editar fácil los
 * niveles; no solo verlo sino editarlo»). Puro: sin BD.
 *
 * Un hueco se resuelve por nivel con su escalera (`resolverHueco`, hueco.ts):
 * cada atleta recibe el peldaño de la misma posición en SU nivel. Hasta hoy
 * cualquier cambio del hueco movía a TODOS los niveles. Un AJUSTE es la
 * excepción de un nivel —«a los N4, el peldaño 2», «a los N3, 40′ en vez de
 * 50′»— y le llega a todo atleta de ese nivel en esa disciplina, al «Aplicar»
 * y en «Ver como», por la misma regla.
 *
 * Qué puede llevar (todo opcional; lo que no lleva es lo del hueco):
 *   · `workoutId`: otro entreno para ese nivel (un peldaño de SU escalera, o
 *     una alternativa de su nivel). Gana sobre la escalera y sobre «fijado».
 *   · `titulo`: un texto propio para ese nivel (sin entreno de la biblioteca).
 *   · `duracionS` / `distanciaM`: lo planificado para ese nivel.
 *
 * Dónde se guarda: `group_plan_slots.ajustes_por_nivel` (jsonb, clave el N
 * como texto), migración 20261025200000_ajustes_por_nivel_en_huecos.sql. Sin
 * ella el hueco se lee sin ajustes y guardar uno dice qué falta.
 *
 * Lo usan `hueco.ts` (resolver), `reparto-del-hueco.ts` (el modal),
 * `plan-del-grupo-queries.ts` (leer), `plan-del-grupo-escritura.ts` (guardar)
 * y `aplicar-plan.ts` (lo planificado de cada atleta).
 */

/** La excepción de un nivel. */
export interface AjusteDeNivel {
  workoutId?: number | null;
  titulo?: string | null;
  duracionS?: number | null;
  distanciaM?: number | null;
}

/** Por nivel N (como texto, «1»…«10»). */
export type AjustesPorNivel = Readonly<Record<string, AjusteDeNivel>>;

/** ⚠️ Los niveles del catálogo (`athlete_levels.n`). */
export const NIVEL_MINIMO = 1;
export const NIVEL_MAXIMO = 10;

const LARGO_MAXIMO_DEL_TEXTO = 2000;

function entero(x: unknown): number | null {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}

function positivo(x: unknown): number | null {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

/** ¿Lleva algo? Un ajuste vacío no es un ajuste. PURA. */
export function ajusteVacio(a: AjusteDeNivel | null | undefined): boolean {
  return !a || (a.workoutId == null && !(a.titulo ?? "").trim() && a.duracionS == null && a.distanciaM == null);
}

/** Un ajuste limpio (lo que no se entiende se ignora); null si queda vacío. PURA. */
export function limpiarAjuste(x: unknown): AjusteDeNivel | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const out: AjusteDeNivel = {};
  const w = entero(r.workoutId);
  if (w != null) out.workoutId = w;
  const t = typeof r.titulo === "string" ? r.titulo.trim().slice(0, LARGO_MAXIMO_DEL_TEXTO) : "";
  if (t && w == null) out.titulo = t;
  const d = positivo(r.duracionS);
  if (d != null) out.duracionS = Math.round(d);
  const m = positivo(r.distanciaM);
  if (m != null) out.distanciaM = Math.round(m);
  return ajusteVacio(out) ? null : out;
}

/** Lo guardado (jsonb) como ajustes válidos; null si no hay ninguno. PURA. */
export function leerAjustesPorNivel(x: unknown): AjustesPorNivel | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, AjusteDeNivel> = {};
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    const n = entero(k);
    if (n == null || n < NIVEL_MINIMO || n > NIVEL_MAXIMO) continue;
    const a = limpiarAjuste(v);
    if (a) out[String(n)] = a;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** El ajuste del nivel `n` (null = ninguno). PURA. */
export function ajusteDelNivel(ajustes: AjustesPorNivel | null | undefined, n: number | null | undefined): AjusteDeNivel | null {
  if (!ajustes || n == null) return null;
  const a = ajustes[String(n)];
  return a && !ajusteVacio(a) ? a : null;
}

/** Los ajustes con el del nivel `n` puesto (o quitado, con null/vacío). PURA. */
export function conAjusteDelNivel(
  ajustes: AjustesPorNivel | null | undefined,
  n: number,
  ajuste: AjusteDeNivel | null,
): AjustesPorNivel | null {
  const out: Record<string, AjusteDeNivel> = { ...(ajustes ?? {}) };
  const limpio = limpiarAjuste(ajuste);
  if (limpio) out[String(n)] = limpio;
  else delete out[String(n)];
  return Object.keys(out).length > 0 ? out : null;
}

/** Los niveles con ajuste, en orden. PURA. */
export function nivelesAjustados(ajustes: AjustesPorNivel | null | undefined): number[] {
  return Object.keys(ajustes ?? {})
    .map(Number)
    .filter((n) => Number.isInteger(n))
    .sort((a, b) => a - b);
}

/** ¿Son los mismos ajustes? (para saber si el borrador cambió). PURA. */
export function mismosAjustes(a: AjustesPorNivel | null | undefined, b: AjustesPorNivel | null | undefined): boolean {
  return JSON.stringify(ordenados(a)) === JSON.stringify(ordenados(b));
}

function ordenados(a: AjustesPorNivel | null | undefined): Array<[string, AjusteDeNivel]> {
  return nivelesAjustados(a).map((n) => {
    const x = a![String(n)]!;
    return [String(n), { workoutId: x.workoutId ?? null, titulo: x.titulo ?? null, duracionS: x.duracionS ?? null, distanciaM: x.distanciaM ?? null }];
  });
}
