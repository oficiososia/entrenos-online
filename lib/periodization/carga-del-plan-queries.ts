/**
 * carga-del-plan-queries.ts — LA LECTURA de lo puesto en un plan, en TSS por
 * día (`cargaColocada`, carga-del-plan.ts): lo que la forma prevista usa en
 * las semanas que tienen sesiones.
 *
 * No hay lectura propia: es la ÚNICA de las asignaciones de un plan
 * (`fetchAsignacionesDeSemanas`) reducida a su TSS antes de salir del
 * servidor (al navegador viaja un número por día, no las asignaciones).
 *
 * Si alguna consulta falla —aunque sea a medias— devuelve el error: con media
 * carga la forma es falsa, no más baja. Lo llama `leerMapaDelAtleta`
 * (mapa-temporada/fuente-del-atleta-queries.ts), que lo enseña como aviso de
 * lectura y proyecta solo con la estimación.
 */
import "server-only";

import { fetchAsignacionesDeSemanas } from "./asignaciones-de-semanas-queries";
import { cargaColocada, type CargaColocada } from "./carga-del-plan";

export async function leerCargaColocada(
  planId: string,
  mesocycleIds: readonly string[],
): Promise<{ ok: true; colocada: CargaColocada } | { ok: false; error: string }> {
  try {
    const { semanas, dataIssues } = await fetchAsignacionesDeSemanas(planId, mesocycleIds);
    if (dataIssues.length > 0) return { ok: false, error: dataIssues.map((i) => i.message).join(" · ") };
    return { ok: true, colocada: cargaColocada(semanas.flatMap((s) => s.assignments)) };
  } catch (err) {
    console.error("[leerCargaColocada]", err);
    return { ok: false, error: err instanceof Error ? err.message : "Error de lectura" };
  }
}
