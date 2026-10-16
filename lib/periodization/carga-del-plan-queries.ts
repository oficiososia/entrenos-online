/**
 * carga-del-plan-queries.ts — LA LECTURA de lo puesto a uno o varios atletas,
 * en TSS y horas por día (`cargaColocada`, carga-del-plan.ts): lo que la
 * forma prevista usa además de la estimación de los bloques.
 *
 * No hay lectura propia de asignaciones: es la ÚNICA
 * (`fetchAsignacionesDeSemanas`) pedida por SEMANAS (`soloSemanas`): las de
 * todos los planes de todos los atletas que tocan su ventana, a la vez, por
 * trozos de `SEMANAS_POR_LECTURA` (PostgREST corta en 1.000 filas sin avisar:
 * 40 semanas de un plan quedan muy por debajo). Se reduce a su TSS antes de
 * salir del servidor (al navegador viaja un número por día, no las
 * asignaciones); las de cada plan se devuelven también, para quien las pinte
 * (la Foto de solo lectura) sin leerlas otra vez.
 *
 * Si alguna consulta de un trozo falla —aunque sea a medias— los atletas de
 * ese trozo salen con `error`: con media carga la forma es falsa, no más baja.
 * Lo llaman `leerMapasDeAtletas` (mapa-temporada/fuente-del-atleta-queries.ts),
 * el mapa del grupo (lib/grupos/mapa-del-grupo-queries.ts) y la tabla de
 * volúmenes del análisis (lib/strava/volumenes-queries.ts).
 */
import "server-only";

import { fetchAsignacionesDeSemanas, type SemanaConAsignaciones } from "./asignaciones-de-semanas-queries";
import { cargaColocada, type CargaColocada } from "./carga-del-plan";

/** Semanas por lectura: 40 semanas × ≤ 25 sesiones caben de sobra en las 1.000 filas. */
export const SEMANAS_POR_LECTURA = 40;

/** Lectura de trozos a la vez como mucho. */
const LECTURAS_A_LA_VEZ = 3;

/** Lo que se pide de un atleta: sus semanas (de sus planes) y la ventana de fechas. */
export interface LoPuestoPedido {
  athleteId: string;
  /** Semanas (`microcycles.id`) de sus planes que tocan la ventana, con su plan. */
  semanas: ReadonlyArray<{ id: string; planId: string }>;
  desde: string;
  hasta: string;
}

export type LoPuestoLeido =
  | {
      ok: true;
      colocada: CargaColocada;
      /** Plan → sus semanas con sus asignaciones (todas las leídas, sin recortar por fechas). */
      porPlan: Map<string, SemanaConAsignaciones[]>;
    }
  | { ok: false; error: string };

function trozos<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Lo puesto a cada atleta pedido. Nunca lanza: un fallo es `ok: false` en SUS atletas. */
export async function leerLoPuestoDeAtletas(pedidos: readonly LoPuestoPedido[]): Promise<Map<string, LoPuestoLeido>> {
  const out = new Map<string, LoPuestoLeido>();
  const planDe = new Map<string, string>();
  const atletaDe = new Map<string, string>();
  for (const p of pedidos) {
    for (const s of p.semanas) {
      planDe.set(s.id, s.planId);
      atletaDe.set(s.id, p.athleteId);
    }
  }

  const leidas: SemanaConAsignaciones[] = [];
  const fallos = new Map<string, string>();
  const lotes = trozos([...planDe.keys()], SEMANAS_POR_LECTURA);
  for (const tanda of trozos(lotes, LECTURAS_A_LA_VEZ)) {
    await Promise.all(
      tanda.map(async (ids) => {
        let error: string | null = null;
        try {
          const r = await fetchAsignacionesDeSemanas(planDe.get(ids[0]!) ?? "", [], { soloSemanas: ids });
          if (r.dataIssues.length > 0) error = r.dataIssues.map((i) => i.message).join(" · ");
          else leidas.push(...r.semanas);
        } catch (err) {
          console.error("[leerLoPuestoDeAtletas]", err);
          error = err instanceof Error ? err.message : "Error de lectura";
        }
        if (error) for (const id of ids) if (!fallos.has(atletaDe.get(id)!)) fallos.set(atletaDe.get(id)!, error);
      }),
    );
  }

  const porAtleta = new Map<string, SemanaConAsignaciones[]>();
  for (const s of leidas) {
    const a = atletaDe.get(s.id);
    if (!a) continue;
    (porAtleta.get(a) ?? porAtleta.set(a, []).get(a)!).push(s);
  }
  for (const p of pedidos) {
    const fallo = fallos.get(p.athleteId);
    if (fallo) {
      out.set(p.athleteId, { ok: false, error: fallo });
      continue;
    }
    const suyas = porAtleta.get(p.athleteId) ?? [];
    const porPlan = new Map<string, SemanaConAsignaciones[]>();
    for (const s of suyas) {
      const plan = planDe.get(s.id)!;
      (porPlan.get(plan) ?? porPlan.set(plan, []).get(plan)!).push(s);
    }
    out.set(p.athleteId, {
      ok: true,
      colocada: cargaColocada(
        suyas.flatMap((s) => s.assignments),
        { desde: p.desde, hasta: p.hasta },
      ),
      porPlan,
    });
  }
  return out;
}
