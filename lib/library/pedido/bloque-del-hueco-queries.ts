/**
 * bloque-del-hueco-queries.ts — LEER el bloque del plan en el que cae el hueco
 * del que se pide un entreno de natación con técnica: la FASE del mesociclo
 * (la banda de metros de la técnica del calentamiento), el mesociclo y la
 * semana del bloque (la ventana en la que se mantiene el foco). Decisión del
 * entrenador del 19-oct-2026: «el volumen de técnica, según fase». Lo puro
 * —qué banda y qué foco salen de ahí— está en `tecnica-en-el-calentamiento.ts`.
 *
 * Mismas fuentes que el plan, sin recalcular nada: `cargarEstructuraDelPlan`
 * (fase, posición de la semana en su bloque y mesociclo: lo de «Duplicar») y
 * `semanaQueContiene` (la semana del plan que contiene el día, la de la fuerza,
 * `fuerza-del-hueco-queries.ts`). El plan sale de `para`:
 *   · `plan`: ese plan;
 *   · `grupo`: el plan del grupo que contiene la fecha (como
 *     `leerTecnicaDelMesocicloVigente`);
 *   · `atleta`: el plan del atleta que contiene la fecha.
 *
 * FAIL-SOFT: sin `para` o sin fecha, o si algo no se puede leer, `null` (la
 * técnica usa la banda media y el foco por semanas del año). Nunca lanza. La
 * RLS del cliente de la request decide qué planes se ven.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts` (`buscarEntreno`,
 * `proponerConIA`), solo con técnica que rige.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { cargarEstructuraDelPlan } from "@/lib/periodization/duplicar-semanas";
import { semanaQueContiene } from "./fuerza-del-hueco-queries";
import type { BloqueDeLaTecnica } from "./tecnica-en-el-calentamiento";

type Db = SupabaseClient<Database>;

/** El plan del hueco: el dado, o el del grupo / atleta que contiene la fecha. `null` si no hay. */
async function planDelHueco(supabase: Db, para: { tipo: "atleta" | "grupo" | "plan"; id: string }, fecha: string): Promise<string | null> {
  if (para.tipo === "plan") return para.id;
  const columna = para.tipo === "grupo" ? "group_id" : "athlete_id";
  const { data, error } = await supabase
    .from("periodizations")
    .select("id")
    .eq(columna, para.id)
    .lte("start_date", fecha)
    .gte("end_date", fecha)
    .order("start_date", { ascending: false })
    .limit(1);
  if (error) return null;
  return ((data ?? []) as Array<{ id: string }>)[0]?.id ?? null;
}

export async function leerBloqueDelHueco(
  supabase: Db,
  para: { tipo: "atleta" | "grupo" | "plan"; id: string } | null | undefined,
  fecha: string | null | undefined,
): Promise<BloqueDeLaTecnica | null> {
  if (!para || !fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  try {
    const planId = await planDelHueco(supabase, para, fecha);
    if (!planId) return null;
    // Estructural: el mismo cliente que usan las demás lecturas del plan.
    const db = supabase as unknown as Parameters<typeof cargarEstructuraDelPlan>[0];
    const estructura = await cargarEstructuraDelPlan(db, planId);
    if (!estructura) return null;
    const semana = semanaQueContiene(estructura.semanas, fecha);
    if (!semana) return null;
    const destino = estructura.destino(semana.id, semana.week_start);
    if (!destino) return null;
    return { fase: destino.phase, bloqueId: destino.bloqueId ?? null, semana: Math.max(1, destino.weekInBlock) };
  } catch (err) {
    console.error("[leerBloqueDelHueco]", err);
    return null;
  }
}
