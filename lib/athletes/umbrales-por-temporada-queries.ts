/**
 * LOS UMBRALES DE CADA TEMPORADA — lectura, cálculo y escritura
 * (`athlete_physiology_temporadas`, migración 20261020230000).
 *
 *   · `leerUmbralesPorTemporada`: lo guardado, para la ficha.
 *   · `calcularUmbralesPorTemporada`: lee el histórico (actividades fundidas
 *     con sus streams, la MMP de los .FIT y el IF de los nados de
 *     TrainingPeaks), calcula (`umbralesPorTemporada`, puro), respeta lo
 *     corregido a mano (`fundirConLoCorregido`), guarda y recalcula el TSS de
 *     todo (`recalcularTssDelAtleta`: cada actividad con los umbrales de su
 *     día, la temporada encima de las fotos —`getUmbralesPorFecha`—).
 *   · `corregirUmbralDeTemporada`: el entrenador corrige un valor; queda
 *     marcado como suyo y no se recalcula.
 *
 * Los umbrales de HOY (`athlete_thresholds` + `athlete_physiology`) solo se
 * tocan para RELLENAR los que están vacíos con los de la última temporada
 * (`rellenarHoyDesdeElHistorico`); uno con valor no se pisa en ningún camino.
 * Errores dichos, nunca tragados: «no se pudo leer» no es «no hay temporadas».
 *
 * Lo llaman las acciones de `app/(app)/athletes/[id]/umbrales-por-temporada-actions.ts`
 * y la ficha (`app/(app)/athletes/[id]/page.tsx`).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { esFaltaDeEsquema, leerActividades, leerTodas } from "@/lib/actividades/leer";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { leerMmpDeTrainingPeaks } from "@/lib/carga/lectura-de-picos";
import { toMmpInputs } from "@/lib/actividades/curva-de-potencia";
import { rellenarHoyDesdeElHistorico, type RellenoDeHoy } from "./hoy-desde-el-historico-queries";
import { recalcularTssDelAtleta } from "./recalcular-tss";
import type { TssRecalculo } from "./threshold-sync";
import type { ColumnaDelTss } from "./umbrales-con-fecha";
import {
  COLUMNAS_DEL_TSS,
  comprobarValor,
  fundirConLoCorregido,
  umbralesPorTemporada,
  type TemporadaGuardada,
  type ValoresDeUmbral,
} from "./umbrales-por-temporada";

type SC = SupabaseClient<Database>;
/** La tabla no está en los tipos generados hasta aplicar la migración. */
const sinTipos = (s: SC) => s as unknown as SupabaseClient;

const TABLA = "athlete_physiology_temporadas";
const SIN_MIGRACION = "Falta aplicar la migración 20261020230000_umbrales_por_temporada.";

/** Una temporada guardada, como la pinta la ficha. */
export interface FilaDeTemporada extends TemporadaGuardada {
  hasta: string;
  respaldo: Partial<Record<ColumnaDelTss, string>>;
}

export type LecturaUmbralesPorTemporada =
  | { ok: true; temporadas: FilaDeTemporada[]; sinMigracion: boolean }
  | { ok: false; error: string };

function aFila(r: Record<string, unknown>): FilaDeTemporada {
  const valores = {} as ValoresDeUmbral;
  for (const c of COLUMNAS_DEL_TSS) valores[c] = (r[c] as number | null) ?? null;
  const corregidos = Array.isArray(r.corregidos)
    ? (r.corregidos as string[]).filter((c): c is ColumnaDelTss => (COLUMNAS_DEL_TSS as readonly string[]).includes(c))
    : [];
  return {
    desde: String(r.desde).slice(0, 10),
    hasta: String(r.hasta).slice(0, 10),
    valores,
    corregidos,
    respaldo: (r.respaldo && typeof r.respaldo === "object" ? r.respaldo : {}) as Partial<Record<ColumnaDelTss, string>>,
  };
}

export async function leerUmbralesPorTemporada(supabase: SC, athleteId: string): Promise<LecturaUmbralesPorTemporada> {
  const { data, error } = await sinTipos(supabase)
    .from(TABLA)
    .select(`desde, hasta, ${COLUMNAS_DEL_TSS.join(", ")}, respaldo, corregidos`)
    .eq("athlete_id", athleteId)
    .order("desde", { ascending: true });
  if (error) {
    if (esFaltaDeEsquema(error)) return { ok: true, temporadas: [], sinMigracion: true };
    return { ok: false, error: error.message };
  }
  return { ok: true, temporadas: ((data ?? []) as unknown as Array<Record<string, unknown>>).map(aFila), sinMigracion: false };
}

/** El IF de TrainingPeaks de los nados importados del atleta, por id (`tp-…`). */
async function leerIfDeNados(supabase: SC, athleteId: string): Promise<{ ok: true; ifTp: Map<string, number> } | { ok: false; error: string }> {
  const r = await leerTodas<{ id: string; sport_type: string; if_tp: number | string | null }>((desde, hasta) =>
    supabase
      .from("trainingpeaks_activities")
      .select("id, sport_type, if_tp")
      .eq("athlete_id", athleteId)
      .not("if_tp", "is", null)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (r.error) return { ok: false, error: r.error.message };
  const ifTp = new Map<string, number>();
  for (const f of r.filas) {
    if (sportToDiscipline(f.sport_type) !== "natacion") continue;
    const v = Number(f.if_tp);
    if (Number.isFinite(v) && v > 0) ifTp.set(f.id, v);
  }
  return { ok: true, ifTp };
}

export type ResultadoCalcular =
  | {
      ok: true;
      temporadas: number;
      tss: TssRecalculo;
      /** Los umbrales de HOY rellenados desde la última temporada (solo los vacíos). */
      hoy?: RellenoDeHoy;
      /** Por qué no se pudo rellenar lo de hoy (las temporadas SÍ se guardaron). */
      errorHoy?: string;
    }
  | { ok: false; error: string };

/**
 * `userId`: quien calcula (el entrenador); firma lo que se rellena en los
 * umbrales de hoy (`updated_by` y el historial de la FC).
 */
export async function calcularUmbralesPorTemporada(supabase: SC, athleteId: string, userId: string): Promise<ResultadoCalcular> {
  const [guardadas, atleta, lectura, nados] = await Promise.all([
    leerUmbralesPorTemporada(supabase, athleteId),
    supabase.from("athletes").select("gender").eq("id", athleteId).maybeSingle(),
    leerActividades(supabase, { athleteIds: [athleteId], detalle: ["streams"] }),
    leerIfDeNados(supabase, athleteId),
  ]);
  if (!guardadas.ok) return { ok: false, error: guardadas.error };
  if (guardadas.sinMigracion) return { ok: false, error: SIN_MIGRACION };
  if (atleta.error) return { ok: false, error: atleta.error.message };
  if (!lectura.ok) return { ok: false, error: lectura.error };
  if (!nados.ok) return { ok: false, error: nados.error };

  // La MMP de su fichero, solo para las salidas de TrainingPeaks sin streams.
  const idsTp = lectura.actividades.flatMap((a) =>
    a.trainingpeaks_id && sportToDiscipline(a.sport_type) === "ciclismo" && toMmpInputs([a]).length === 0 ? [a.trainingpeaks_id] : [],
  );
  const mmp = idsTp.length > 0 ? await leerMmpDeTrainingPeaks(supabase as unknown as SupabaseClient, idsTp) : { ok: true as const, mmp: new Map() };
  if (!mmp.ok) return { ok: false, error: mmp.error };

  const calculadas = umbralesPorTemporada({
    actividades: lectura.actividades,
    mmpTp: mmp.mmp,
    ifTp: nados.ifTp,
    sexo: atleta.data?.gender ?? null,
  });
  if (calculadas.length === 0) return { ok: false, error: "No hay actividades de las que sacar umbrales." };

  const fundidas = fundirConLoCorregido(calculadas, guardadas.temporadas);
  const filas = fundidas.map((t) => ({
    athlete_id: athleteId,
    desde: t.desde,
    hasta: t.hasta,
    ...t.valores,
    respaldo: t.respaldo,
    corregidos: t.corregidos,
    calculado_el: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }));
  const { error } = await sinTipos(supabase).from(TABLA).upsert(filas, { onConflict: "athlete_id,desde" });
  if (error) return { ok: false, error: esFaltaDeEsquema(error) ? SIN_MIGRACION : error.message };

  // Los umbrales de HOY que estén vacíos, con los de la última temporada
  // (nunca pisa uno con valor). Antes del recálculo: se hace UNA vez, al final.
  const relleno = await rellenarHoyDesdeElHistorico(
    supabase,
    athleteId,
    userId,
    fundidas.map((t) => ({ desde: t.desde, valores: t.valores, respaldo: t.respaldo })),
  );

  const tss = await recalcularTssDelAtleta(supabase, athleteId, "calcularUmbralesPorTemporada");
  return relleno.ok
    ? { ok: true, temporadas: filas.length, tss, hoy: relleno }
    : { ok: true, temporadas: filas.length, tss, errorHoy: relleno.error };
}

export type ResultadoCorregir = { ok: true; tss: TssRecalculo } | { ok: false; error: string };

export async function corregirUmbralDeTemporada(
  supabase: SC,
  athleteId: string,
  desde: string,
  columna: ColumnaDelTss,
  valor: number | null,
): Promise<ResultadoCorregir> {
  if (!(COLUMNAS_DEL_TSS as readonly string[]).includes(columna)) return { ok: false, error: "Columna no válida." };
  const malo = comprobarValor(columna, valor);
  if (malo) return { ok: false, error: malo };

  const lectura = await leerUmbralesPorTemporada(supabase, athleteId);
  if (!lectura.ok) return { ok: false, error: lectura.error };
  if (lectura.sinMigracion) return { ok: false, error: SIN_MIGRACION };
  const fila = lectura.temporadas.find((t) => t.desde === desde);
  if (!fila) return { ok: false, error: "Esa temporada no está guardada." };

  const corregidos = fila.corregidos.includes(columna) ? fila.corregidos : [...fila.corregidos, columna];
  const { data, error } = await sinTipos(supabase)
    .from(TABLA)
    .update({
      [columna]: valor,
      corregidos,
      respaldo: { ...fila.respaldo, [columna]: "a mano" },
      updated_at: new Date().toISOString(),
    })
    .eq("athlete_id", athleteId)
    .eq("desde", desde)
    .select("desde");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "No se pudo guardar (sin permiso sobre este atleta)." };

  const tss = await recalcularTssDelAtleta(supabase, athleteId, "corregirUmbralDeTemporada");
  return { ok: true, tss };
}
