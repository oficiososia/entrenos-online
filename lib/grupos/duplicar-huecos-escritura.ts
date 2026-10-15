/**
 * duplicar-huecos-escritura.ts — «Duplicar semana» del PLAN DEL GRUPO contra la
 * BD: la vista previa (solo lee), la escritura y su «Deshacer».
 *
 * La vista previa y la escritura llaman a la MISMA lectura y al MISMO plan
 * (`planDeDuplicarHuecos`, duplicar-huecos.ts): lo que se enseña es lo que se
 * escribe. Ninguna regla vive aquí.
 *
 * Escribe en `group_plan_slots` y en nada más: los atletas no reciben nada
 * hasta «Aplicar», como cualquier hueco nuevo. Lo que se quita al sustituir es
 * un borrado en blando (`quitarHueco`, el de siempre), así que «Deshacer»
 * quita las copias y devuelve lo que había.
 *
 * Solo lee columnas sueltas (sin embebidos): corre igual en Supabase y en el
 * Postgres en memoria de sus tests (`duplicar-huecos-escritura.test.ts`).
 * Lo llaman las server actions de `app/(app)/athletes/grupos/plan-del-grupo-actions.ts`.
 */

import { todayIso } from "@/lib/periodization/utils";
import {
  filaDeHuecoNuevo,
  planDeDuplicarHuecos,
  semanasSiguientes,
  type ElegirPeldano,
  type PlanDeDuplicado,
  type SemanaDelPlanDelGrupo,
} from "./duplicar-huecos";
import type { HuecoDelGrupo } from "./hueco";
import { esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import { aHueco, leerHuecosDelGrupo } from "./plan-del-grupo-queries";
import { MENSAJE_PLAN_PENDIENTE, quitarHueco, type Resultado } from "./plan-del-grupo-escritura";

/** Tope de semanas de una vez (el mismo que «Duplicar» en el plan de un atleta). */
export const MAX_SEMANAS_DUPLICAR = 12;

export interface PeticionDeDuplicado {
  planId: string;
  /** La semana que se copia. */
  origenId: string;
  /** Cuántas semanas siguientes (1…12). */
  cuantas: number;
  /** La segunda confirmación: sustituir los huecos que ya haya en el destino. */
  sustituir: boolean;
  /** Hoy ISO (inyectable en tests). */
  hoy?: string;
  /**
   * La política de progresión del peldaño (`ElegirPeldano`, duplicar-huecos.ts).
   * Sin ella, las copias llevan el mismo peldaño.
   */
  elegirPeldano?: ElegirPeldano;
  /** Con `elegirPeldano`: el entreno de referencia de cada peldaño (quien tiene el catálogo). */
  referenciaEnPeldano?: (hueco: HuecoDelGrupo, peldano: number) => number | null;
}

function fallo(error: { code?: string; message?: string } | null | undefined, donde: string): { ok: false; error: string } {
  if (esGruposSinActivar(error)) return { ok: false, error: MENSAJE_PLAN_PENDIENTE };
  console.error(`[duplicar huecos] ${donde}`, error);
  return { ok: false, error: error?.message ?? "No se pudo leer el plan del grupo." };
}

/** Lee lo justo y calcula el plan. La comparten la vista previa y la escritura. */
async function leerYPlanificar(supabase: SupabaseLike, p: PeticionDeDuplicado): Promise<Resultado<PlanDeDuplicado>> {
  if (!Number.isInteger(p.cuantas) || p.cuantas < 1 || p.cuantas > MAX_SEMANAS_DUPLICAR) {
    return { ok: false, error: `Elige entre 1 y ${MAX_SEMANAS_DUPLICAR} semanas.` };
  }
  const { data: plan, error: pErr } = await supabase
    .from("periodizations")
    .select("id, group_id")
    .eq("id", p.planId)
    .maybeSingle();
  if (pErr) return fallo(pErr, "leer el plan");
  if (!plan || !(plan as { group_id: string | null }).group_id) return { ok: false, error: "Ese plan no es de un grupo." };

  const { data: mesos, error: mErr } = await supabase.from("mesocycles").select("id").eq("periodization_id", p.planId);
  if (mErr) return fallo(mErr, "leer los bloques");
  const mesoIds = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
  const { data: micros, error: sErr } = mesoIds.length
    ? await supabase.from("microcycles").select("id, week_start, microcycle_type").in("mesocycle_id", mesoIds)
    : { data: [], error: null };
  if (sErr) return fallo(sErr, "leer las semanas");
  const semanas: SemanaDelPlanDelGrupo[] = ((micros ?? []) as Array<{ id: string; week_start: string; microcycle_type: string | null }>)
    .map((m) => ({ id: m.id, weekStart: m.week_start, microcycleType: m.microcycle_type ?? null }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  const origen = semanas.find((s) => s.id === p.origenId);
  if (!origen) return { ok: false, error: "Esa semana no es de este plan." };
  const destinos = semanasSiguientes(semanas, origen.id, p.cuantas);
  if (destinos.length === 0) return { ok: false, error: "No hay semanas después de esta en el plan." };

  const ids = [origen.id, ...destinos.map((d) => d.id)];
  const hRes = await leerHuecosDelGrupo(supabase, (q) => q.in("microcycle_id", ids).is("borrado_en", null));
  if (hRes.error) return fallo(hRes.error, "leer los huecos");
  const weekStartPorSemana = new Map(semanas.map((s) => [s.id, s.weekStart] as const));
  const huecos = ((hRes.data ?? []) as Parameters<typeof aHueco>[0][])
    .map((r) => aHueco(r, weekStartPorSemana))
    .filter((h): h is HuecoDelGrupo => h != null && !h.borrado);
  const delOrigen = huecos.filter((h) => h.microcycleId === origen.id);
  if (delOrigen.length === 0) return { ok: false, error: "Esta semana no tiene huecos que duplicar." };
  const existentes = new Map<string, HuecoDelGrupo[]>();
  for (const h of huecos) {
    if (h.microcycleId === origen.id) continue;
    existentes.set(h.microcycleId, [...(existentes.get(h.microcycleId) ?? []), h]);
  }

  return {
    ok: true,
    data: planDeDuplicarHuecos({
      origen,
      huecosDelOrigen: delOrigen,
      destinos,
      existentes,
      hoy: p.hoy ?? todayIso(),
      sustituir: p.sustituir === true,
      elegirPeldano: p.elegirPeldano,
      referenciaEnPeldano: p.referenciaEnPeldano,
    }),
  };
}

/** Lo que haría «Duplicar», sin escribir nada. */
export async function previsualizarDuplicadoDeHuecos(
  supabase: SupabaseLike,
  p: PeticionDeDuplicado,
): Promise<Resultado<PlanDeDuplicado>> {
  return leerYPlanificar(supabase, p);
}

export interface DuplicadoHecho {
  plan: PlanDeDuplicado;
  /** Ids de los huecos creados (para «Deshacer»). */
  creados: string[];
  /** Ids de los huecos que se quitaron al sustituir (para «Deshacer»). */
  quitados: string[];
}

/**
 * Duplica: escribe EXACTAMENTE el plan de la vista previa. Primero crea las
 * copias; si después falla quitar lo sustituido, borra las copias recién
 * creadas (aún no han llegado a nadie) y devuelve lo que ya se hubiera quitado.
 */
export async function duplicarHuecos(supabase: SupabaseLike, p: PeticionDeDuplicado): Promise<Resultado<DuplicadoHecho>> {
  const r = await leerYPlanificar(supabase, p);
  if (!r.ok) return r;
  const plan = r.data;
  const filas = plan.destinos.flatMap((d) => d.nuevos.map((h) => filaDeHuecoNuevo(p.planId, h)));
  const aQuitar = plan.destinos.flatMap((d) => d.aQuitar);
  if (filas.length === 0) return { ok: true, data: { plan, creados: [], quitados: [] } };

  const { data, error } = await supabase.from("group_plan_slots").insert(filas).select("id");
  if (error || !data) return fallo(error, "crear las copias");
  const creados = (data as Array<{ id: string }>).map((x) => x.id);

  const quitados: string[] = [];
  for (const id of aQuitar) {
    const q = await quitarHueco(supabase, id);
    if (!q.ok) {
      await supabase.from("group_plan_slots").delete().in("id", creados);
      for (const devuelto of quitados) await quitarHueco(supabase, devuelto, true);
      return q;
    }
    quitados.push(id);
  }
  return { ok: true, data: { plan, creados, quitados } };
}

/** «Deshacer» del duplicado: quita las copias y devuelve lo que se sustituyó. */
export async function deshacerDuplicadoDeHuecos(
  supabase: SupabaseLike,
  d: { planId: string; creados: readonly string[]; quitados: readonly string[] },
): Promise<Resultado<{ quitadas: number; devueltos: number }>> {
  const todos = [...d.creados, ...d.quitados];
  if (todos.length === 0) return { ok: true, data: { quitadas: 0, devueltos: 0 } };
  // Solo huecos de ESTE plan: los ids vienen del cliente.
  const { data, error } = await supabase.from("group_plan_slots").select("id").eq("periodization_id", d.planId).in("id", todos);
  if (error) return fallo(error, "leer los huecos a deshacer");
  const delPlan = new Set(((data ?? []) as Array<{ id: string }>).map((x) => x.id));
  let quitadas = 0;
  for (const id of d.creados) {
    if (!delPlan.has(id)) continue;
    const q = await quitarHueco(supabase, id);
    if (!q.ok) return q;
    quitadas += 1;
  }
  let devueltos = 0;
  for (const id of d.quitados) {
    if (!delPlan.has(id)) continue;
    const q = await quitarHueco(supabase, id, true);
    if (!q.ok) return q;
    devueltos += 1;
  }
  return { ok: true, data: { quitadas, devueltos } };
}
