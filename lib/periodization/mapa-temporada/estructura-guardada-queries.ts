/**
 * estructura-guardada-queries.ts — Lee los BLOQUES de un plan cualquiera tal
 * como están en BD (mesociclos, semanas y la casilla de cada deporte) en la
 * forma del mapa de temporada (`EstructuraGuardada`, cambios-de-bloques.ts),
 * con el patrón de descarga de cada bloque (`loading_pattern`) y el tipo de
 * cada semana (`microcycle_type`), que `descargas.ts` sabe leer, y la
 * profundidad de su descarga (`deload_factor`, en la MISMA consulta de los
 * bloques; sin su migración —42703— se repite la consulta sin ella y todos
 * quedan en «la del ciclo», 20261017200000_mesocycles_deload_factor), y las
 * horas puestas a mano en cada semana (`planned_hours_override`, en la MISMA
 * consulta de las semanas, con la misma vuelta atrás sin su migración:
 * 20261018120000_microcycles_planned_hours_override), y la subida por semana
 * de carga del plan (`periodizations.load_ramp_per_week`, la del plan de grupo
 * si el del atleta no tiene; `subida-del-plan-queries.ts`, fail-soft).
 *
 * Lo que cuelga de cada semana (los huecos del plan de un grupo, los entrenos
 * del plan de un atleta) NO se decide aquí: lo cuenta quien llama
 * (`contarPorSemana`), porque es lo único que cambia entre los dos.
 *
 * Además devuelve lo que el entrenador fijó A MANO en cada bloque fuera de su
 * casilla (modo, limitador, «ajustado»), que el plan de un atleta no deja
 * perder al quitar un bloque.
 *
 * Es la ÚNICA lectura de la estructura: la usan el grupo
 * (`lib/grupos/bloques-del-plan-queries.ts`, con sus huecos), el atleta
 * (`plan-del-atleta-queries.ts`, con sus entrenos) y, en tanda para muchos
 * planes (`leerEstructurasGuardadas`), la tabla del equipo
 * (`equipo/equipo-queries.ts`) y las semanas cuyos entrenos lee la tabla de
 * volúmenes (`lib/carga/volumenes-queries.ts`). Cliente estructural.
 */

import type { EstructuraGuardada } from "./cambios-de-bloques";
import { leerCasillas, type SupabaseLike } from "./casillas-queries";
import { num, type BloqueAMano } from "./fuente-del-atleta";
import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { esAjusteDeDescarga } from "@/lib/periodization/factor-de-descarga";
import { horasAManoLeidas } from "@/lib/periodization/horas-a-mano";
import { leerSubidasDePlanes } from "@/lib/periodization/subida-del-plan-queries";

export interface EstructuraLeida {
  guardado: EstructuraGuardada;
  /** Bloque (`mesocycles.id`) → lo fijado a mano fuera de la casilla. Solo los que tienen algo. */
  bloquesAMano: Record<string, BloqueAMano>;
  /** ¿Están las columnas de la casilla (migración 20261014163000)? */
  casillasCompletas: boolean;
  /** Avisos que no impiden leer (p. ej. no se pudieron leer las casillas). */
  avisos: string[];
}

export type ResultadoEstructura = { ok: true; data: EstructuraLeida } | { ok: false; error: string };

/** Lo que cuelga de cada semana (id → n), contado por quien llama. */
type ContarPorSemana = (semanaIds: readonly string[]) => Promise<{ porSemana: Map<string, number>; error: string | null }>;

/**
 * Cuántos ids van en cada `.in()`: PostgREST corta en 1.000 filas y no avisa,
 * así que los bloques y las semanas de muchos planes se piden por trozos.
 */
const IDS_POR_CONSULTA = 40;

function trozos<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

interface MesoLeido {
  id: string;
  periodization_id: string;
  start_date: string;
  end_date: string;
  order_index: number;
  phase_id: number | null;
  coach_block_objective: string | null;
  weekly_hours_target: unknown;
  loading_pattern: string | null;
  coach_block_mode: string | null;
  coach_limiter_discipline: string | null;
  coach_block_adjusted: boolean | null;
  /** Ausente si falta la migración 20261017200000. */
  deload_factor?: unknown;
}

const COLUMNAS_DEL_BLOQUE =
  "id, periodization_id, start_date, end_date, order_index, phase_id, coach_block_objective, weekly_hours_target, loading_pattern, coach_block_mode, coach_limiter_discipline, coach_block_adjusted";

const COLUMNAS_DE_LA_SEMANA = "id, mesocycle_id, week_start, microcycle_type";

function factorLeido(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return esAjusteDeDescarga(n) ? n : null;
}

/** La estructura del plan `p`. `contarPorSemana` da lo que cuelga de cada semana (id → n). */
export async function leerEstructuraGuardada(
  supabase: SupabaseLike,
  p: { id: string; start_date: string; end_date: string },
  contarPorSemana: ContarPorSemana,
): Promise<ResultadoEstructura> {
  const r = (await leerEstructurasGuardadas(supabase, [p], contarPorSemana)).get(p.id);
  return r ?? { ok: false, error: "No se pudieron leer los bloques del plan." };
}

/**
 * La estructura de VARIOS planes de una vez (la tabla del equipo): las fases
 * se leen UNA vez y los bloques, semanas y casillas en tanda por
 * `periodization_id` / `mesocycle_id`, en vez de 4 consultas por plan. Lo que
 * falla se marca en SU plan (`ok: false`), no en todos.
 */
export async function leerEstructurasGuardadas(
  supabase: SupabaseLike,
  planes: ReadonlyArray<{ id: string; start_date: string; end_date: string }>,
  contarPorSemana: ContarPorSemana,
): Promise<Map<string, ResultadoEstructura>> {
  const out = new Map<string, ResultadoEstructura>();
  if (planes.length === 0) return out;
  const fallo = new Map<string, string>();
  const ponFallo = (planId: string, error: string) => {
    if (!fallo.has(planId)) fallo.set(planId, error);
  };

  const [mResList, fRes, subidas] = await Promise.all([
    Promise.all(
      trozos(planes.map((p) => p.id), IDS_POR_CONSULTA).map(async (ids) => ({
        ids,
        r: await (async () => {
          const conFactor = await supabase
            .from("mesocycles")
            .select(`${COLUMNAS_DEL_BLOQUE}, deload_factor`)
            .in("periodization_id", ids);
          if (!isMissingColumnError(conFactor.error)) return conFactor;
          return supabase.from("mesocycles").select(COLUMNAS_DEL_BLOQUE).in("periodization_id", ids);
        })(),
      })),
    ),
    supabase.from("training_phases").select("id, code"),
    leerSubidasDePlanes(supabase, planes.map((p) => p.id)),
  ]);
  if (fRes.error) {
    const error = `No se pudieron leer las fases (${fRes.error.message ?? "error"}).`;
    for (const p of planes) out.set(p.id, { ok: false, error });
    return out;
  }
  const codigoDeFase = new Map(((fRes.data ?? []) as Array<{ id: number; code: string }>).map((f) => [f.id, f.code] as const));

  const mesos: MesoLeido[] = [];
  for (const { ids, r } of mResList) {
    if (r.error) {
      for (const id of ids) ponFallo(id, `No se pudieron leer los bloques del plan (${r.error.message ?? "error"}).`);
      continue;
    }
    mesos.push(...((r.data ?? []) as MesoLeido[]));
  }
  const planDelMeso = new Map(mesos.map((m) => [m.id, m.periodization_id] as const));
  const mesoIds = mesos.map((m) => m.id);

  const [sResList, casillasList] = await Promise.all([
    Promise.all(
      trozos(mesoIds, IDS_POR_CONSULTA).map(async (ids) => ({
        ids,
        r: await (async () => {
          const conHoras = await supabase
            .from("microcycles")
            .select(`${COLUMNAS_DE_LA_SEMANA}, planned_hours_override`)
            .in("mesocycle_id", ids);
          if (!isMissingColumnError(conHoras.error)) return conHoras;
          return supabase.from("microcycles").select(COLUMNAS_DE_LA_SEMANA).in("mesocycle_id", ids);
        })(),
      })),
    ),
    Promise.all(trozos(mesoIds, IDS_POR_CONSULTA).map(async (ids) => ({ ids, c: await leerCasillas(supabase, ids) }))),
  ]);

  const semanas: Array<{
    id: string;
    mesocycle_id: string;
    week_start: string;
    microcycle_type: string | null;
    /** Ausente si falta la migración 20261018120000. */
    planned_hours_override?: unknown;
  }> = [];
  for (const { ids, r } of sResList) {
    if (r.error) {
      for (const m of ids) ponFallo(planDelMeso.get(m) ?? "", `No se pudieron leer las semanas del plan (${r.error.message ?? "error"}).`);
      continue;
    }
    semanas.push(...((r.data ?? []) as typeof semanas));
  }
  const tiposPorBloque = new Map<string, EstructuraGuardada["bloques"][number]["tipos"]>();
  const avisosDelPlan = new Map<string, string[]>();
  let casillasCompletas = true;
  for (const { ids, c } of casillasList) {
    if (!c.migracion) casillasCompletas = false;
    for (const [id, tipos] of c.porBloque) tiposPorBloque.set(id, tipos);
    if (c.error) {
      for (const m of ids) {
        const planId = planDelMeso.get(m) ?? "";
        const avisos = avisosDelPlan.get(planId) ?? [];
        const aviso = `No se pudieron leer las casillas de los deportes (${c.error}).`;
        if (!avisos.includes(aviso)) avisos.push(aviso);
        avisosDelPlan.set(planId, avisos);
      }
    }
  }

  const cuenta = await contarPorSemana(semanas.map((x) => x.id));

  for (const p of planes) {
    const error = fallo.get(p.id) ?? cuenta.error;
    if (error) {
      out.set(p.id, { ok: false, error });
      continue;
    }
    const susMesos = mesos.filter((m) => m.periodization_id === p.id);
    const suyos = new Set(susMesos.map((m) => m.id));
    const bloquesAMano: Record<string, BloqueAMano> = {};
    for (const m of susMesos) {
      const modo = m.coach_block_mode ?? null;
      const limitador = m.coach_limiter_discipline ?? null;
      const ajustado = m.coach_block_adjusted === true;
      if (modo || limitador || ajustado) bloquesAMano[m.id] = { modo, limitador, ajustado };
    }
    const guardado: EstructuraGuardada = {
      inicio: p.start_date,
      fin: p.end_date,
      subida_por_semana: subidas.porPlan.get(p.id) ?? null,
      bloques: [...susMesos]
        .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index)
        .map((m) => ({
          id: m.id,
          inicio: m.start_date,
          fin: m.end_date,
          phase_code: m.phase_id != null ? (codigoDeFase.get(m.phase_id) ?? null) : null,
          objetivo: m.coach_block_objective ?? null,
          horas: num(m.weekly_hours_target),
          tipos: tiposPorBloque.get(m.id) ?? {},
          loading_pattern: m.loading_pattern ?? null,
          deload_factor: factorLeido(m.deload_factor),
        })),
      semanas: semanas
        .filter((x) => suyos.has(x.mesocycle_id))
        .map((x) => ({
          id: x.id,
          lunes: x.week_start,
          mesocycle_id: x.mesocycle_id,
          microcycle_type: x.microcycle_type,
          huecos: cuenta.porSemana.get(x.id) ?? 0,
          horas_a_mano: horasAManoLeidas(x.planned_hours_override),
        })),
    };
    out.set(p.id, { ok: true, data: { guardado, bloquesAMano, casillasCompletas, avisos: avisosDelPlan.get(p.id) ?? [] } });
  }
  return out;
}
