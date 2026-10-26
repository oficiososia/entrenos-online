/**
 * subida-del-plan-queries.ts — Leer y guardar el AJUSTE del entrenador de la
 * SUBIDA POR SEMANA DE CARGA de un plan (`periodizations.load_ramp_per_week`,
 * 0-0,15; null = la suya, `rampa-del-ciclo.ts`).
 *
 * El plan de un atleta que viene del plan de su grupo (`group_plan_id`) y no
 * tiene ajuste propio usa el del grupo: el entrenador lo pone una vez, en el
 * mapa del grupo, y vale para todos.
 *
 * FAIL-SOFT con y sin la migración 20261026120000_periodizations_load_ramp_per_week
 * (el mismo patrón que `factor-de-descarga-queries.ts`):
 *   · leer sin la columna (42703 / PGRST204) devuelve un mapa vacío y
 *     `migracion: false`: todos los planes van con la suya;
 *   · guardar sin la columna no escribe, no falla, y si traía un ajuste
 *     devuelve el aviso «falta aplicar un cambio» (`MENSAJE_SUBIDA_PENDIENTE`).
 * Nunca lanza.
 *
 * Lo llaman la lectura de la estructura del mapa
 * (`mapa-temporada/estructura-guardada-queries.ts`: mapa, tabla del equipo,
 * Poner la semana y el volumen de «Progresar», que componen con
 * `mapaDelBorrador`), su escritor (`mapa-temporada/escribir-cambios.ts`) y los
 * dos sembradores del motor que ponen HORAS o TSS con
 * `resolveWeekPlansByMicrocycle` (`seed-plan-volume-core.ts`,
 * `seed-target-tss-core.ts`). Los demás llamantes de esa función solo leen el
 * TIPO de semana, que la subida no cambia. Cliente estructural.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { esAjusteDeSubida, redondearSubida } from "./rampa-del-ciclo";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const MIGRACION_SUBIDA = "20261026120000_periodizations_load_ramp_per_week";

export const MENSAJE_SUBIDA_PENDIENTE =
  `Los bloques se han guardado, pero la subida por semana no: falta aplicar un cambio en la base de datos (${MIGRACION_SUBIDA}).`;

const IDS_POR_CONSULTA = 40;

export interface SubidasLeidas {
  /** Plan → su ajuste (el propio o, si no tiene, el de su plan de grupo). Solo los que tienen uno. */
  porPlan: Map<string, number>;
  /** ¿Está la columna? (false = migración sin aplicar). */
  migracion: boolean;
}

export function subidaLeida(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return esAjusteDeSubida(n) ? n : null;
}

type Fila = { id: string; load_ramp_per_week: unknown; group_plan_id: string | null };

async function leerFilas(supabase: SupabaseLike, ids: readonly string[]): Promise<{ filas: Fila[]; migracion: boolean }> {
  const filas: Fila[] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
    const { data, error } = await supabase
      .from("periodizations")
      .select("id, load_ramp_per_week, group_plan_id")
      .in("id", ids.slice(i, i + IDS_POR_CONSULTA));
    if (error) {
      if (isMissingColumnError(error)) return { filas: [], migracion: false };
      console.error("[subida del plan] leer", error);
      continue;
    }
    filas.push(...((data ?? []) as Fila[]));
  }
  return { filas, migracion: true };
}

/** El ajuste de cada uno de `planIds` (con el de su plan de grupo si no tiene). Nunca lanza. */
export async function leerSubidasDePlanes(supabase: SupabaseLike, planIds: readonly string[]): Promise<SubidasLeidas> {
  const porPlan = new Map<string, number>();
  const ids = [...new Set(planIds)].filter(Boolean);
  if (ids.length === 0) return { porPlan, migracion: true };
  try {
    const propios = await leerFilas(supabase, ids);
    if (!propios.migracion) return { porPlan, migracion: false };
    const sinAjuste: Fila[] = [];
    for (const f of propios.filas) {
      const s = subidaLeida(f.load_ramp_per_week);
      if (s != null) porPlan.set(f.id, s);
      else if (f.group_plan_id) sinAjuste.push(f);
    }
    if (sinAjuste.length > 0) {
      const delGrupo = await leerFilas(supabase, [...new Set(sinAjuste.map((f) => f.group_plan_id!))]);
      const porGrupo = new Map(delGrupo.filas.map((f) => [f.id, subidaLeida(f.load_ramp_per_week)] as const));
      for (const f of sinAjuste) {
        const s = porGrupo.get(f.group_plan_id!);
        if (s != null) porPlan.set(f.id, s);
      }
    }
    return { porPlan, migracion: true };
  } catch (e) {
    console.error("[subida del plan] leer", e);
    return { porPlan, migracion: true };
  }
}

/** El ajuste de UN plan (null = la suya). Nunca lanza. */
export async function leerSubidaDelPlan(supabase: SupabaseLike, planId: string | null | undefined): Promise<number | null> {
  if (!planId) return null;
  return (await leerSubidasDePlanes(supabase, [planId])).porPlan.get(planId) ?? null;
}

export type SubidaGuardada = { ok: true; aviso: string | null } | { ok: false; error: string };

/** Escribe `load_ramp_per_week` del plan (null = vuelve a la suya). Nunca lanza. */
export async function guardarSubidaDelPlan(
  supabase: SupabaseLike,
  planId: string,
  subida: number | null,
): Promise<SubidaGuardada> {
  try {
    const valor = subida == null ? null : redondearSubida(subida);
    const { error } = await supabase.from("periodizations").update({ load_ramp_per_week: valor }).eq("id", planId);
    if (!error) return { ok: true, aviso: null };
    if (isMissingColumnError(error)) return { ok: true, aviso: valor != null ? MENSAJE_SUBIDA_PENDIENTE : null };
    return { ok: false, error: `No se pudo guardar la subida por semana: ${error.message ?? "error"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar la subida por semana." };
  }
}
