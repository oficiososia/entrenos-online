/**
 * sobrantes-en-icu.ts — QUÉ EVENTOS NUESTROS SOBRAN en el calendario de
 * intervals.icu de una semana, para quitarlos al publicarla. PURO.
 *
 * Una sesión borrada del plan dejaba de enviarse, pero su evento seguía en el
 * reloj del atleta (errores-pro 2026-12, «sin arreglar»). Y un brick que cambia
 * de tramos (`eo-<id>-t1…`, `brick-en-tramos.ts`) dejaba los tramos viejos.
 *
 * Solo se toca lo NUESTRO (`external_id` que lee `asignacionDeExternalId`),
 * solo de hoy en adelante (lo pasado es su historia) y nunca lo que esta
 * publicación acaba de mandar. Un evento sobra si:
 *  · su asignación es de ESTA semana, se ha publicado con otros ids y el suyo
 *    ya no está (el brick cambió de tramos o dejó de serlo), o
 *  · su asignación ya no existe en la base (`existentes` no la tiene).
 * Una sesión de esta semana que no se pudo componer (`fallidas`) no se toca:
 * sigue en el plan aunque hoy no viaje.
 *
 * Lo llama `publishWeekToIntervalsIcu` (app/(app)/periodization/publish-icu-actions.ts).
 */

import { asignacionDeExternalId as leerId } from "@/lib/publish/icu-payload";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Solo los nuestros con un id de asignación de verdad (uuid): nada más se borra. */
function asignacionDeExternalId(ext: string | null | undefined) {
  const a = leerId(ext);
  return a && UUID.test(a.assignmentId) ? a : null;
}

export interface EventoEnIcu {
  id?: number | string | null;
  external_id?: string | null;
  start_date_local?: string | null;
}

export interface Sobrante {
  id: number | string;
  external_id: string;
}

export function sobrantesEnIcu(input: {
  enIcu: readonly EventoEnIcu[];
  /** Los `external_id` que se acaban de publicar. */
  publicados: readonly string[];
  /** Las asignaciones de esta semana que no se pudieron componer. */
  fallidas: readonly string[];
  /** Las asignaciones (de cualquier semana) que siguen en la base. */
  existentes: ReadonlySet<string>;
  /** `YYYY-MM-DD`: lo anterior no se toca. */
  hoy: string;
}): Sobrante[] {
  const publicados = new Set(input.publicados);
  const publicadas = new Set(
    input.publicados.map((e) => asignacionDeExternalId(e)?.assignmentId).filter((x): x is string => Boolean(x)),
  );
  const fallidas = new Set(input.fallidas);
  const out: Sobrante[] = [];
  for (const e of input.enIcu) {
    const ext = e.external_id ?? null;
    const a = asignacionDeExternalId(ext);
    if (!a || !ext || e.id == null) continue;
    if (publicados.has(ext) || fallidas.has(a.assignmentId)) continue;
    if ((e.start_date_local ?? "").slice(0, 10) < input.hoy) continue;
    if (publicadas.has(a.assignmentId) || !input.existentes.has(a.assignmentId)) out.push({ id: e.id, external_id: ext });
  }
  return out;
}

/** Las asignaciones a las que apunta algún evento nuestro (para preguntar a la base si siguen). */
export function asignacionesEnIcu(enIcu: readonly EventoEnIcu[]): string[] {
  return [...new Set(enIcu.map((e) => asignacionDeExternalId(e.external_id)?.assignmentId).filter((x): x is string => Boolean(x)))];
}
