/**
 * contexto-de-semana-queries.ts — Todo lo que la SEMANA EDITABLE necesita
 * saber del entrenador y del atleta además de las propias semanas: las
 * sesiones del entrenador (para «Más opciones…»), las zonas del atleta, las
 * piezas de calentamiento y de vuelta a la calma que puede elegir, los
 * mensajes sin leer por sesión, las escaleras de las celdas que el plan usa,
 * lo HECHO de cada sesión y lo que viene del plan del grupo.
 *
 * Son lecturas del entrenador o del atleta, no del plan: no saben qué pantalla
 * las pide. Se cargan EN PARALELO y todas degradan con gracia (cada lectura
 * ya lo hace por su cuenta; aquí no se añade ningún fallo nuevo).
 *
 * Lo llaman `app/(app)/periodization/[id]/page.tsx` (la vista de semanas del
 * plan) y `leerSemanasDelAtleta` (mapa-temporada/semanas-del-atleta-queries.ts:
 * la semana abierta debajo del mapa de temporada). Las semanas con sus
 * asignaciones salen de `fetchAsignacionesDeSemanas`. Además,
 * `fetchSemanasQueSePuedenCompletar` dice qué semanas tienen los objetivos de
 * zona con los que «Completar» reparte (solo lo pide el mapa del atleta: un
 * plan creado desde el mapa no tiene metodología).
 */
import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getAthleteZones, type AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import { leerVinculoDelPlanDelAtleta, type VinculoDelPlan } from "@/lib/grupos/plan-del-grupo-queries";
import { fetchUnreadMapForPlan } from "@/lib/messages/queries";
import { fetchHechoPorAsignacion } from "@/lib/carga/coach-queries";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import { fetchEscalerasDeCeldas, type EscalerasResult } from "./fetch-escaleras";
import { fetchUserSessions, type MicrocycleRow, type UserSessionSummary } from "./queries";
import { celdasDeSemanas } from "./trayectoria-escalera";
import type { ActividadHecha } from "./vista-semanas";

export interface ContextoDeSemana {
  /** Las sesiones del entrenador, para la pestaña «Sesión completa» de «Más opciones…». */
  userSessions: UserSessionSummary[];
  athleteZones: AthleteDisciplineZones[];
  /** Piezas de calentamiento que el entrenador puede elegir para una sesión. */
  warmupOptions: WarmupCooldownOption[];
  /** Piezas de vuelta a la calma que el entrenador puede elegir para una sesión. */
  cooldownOptions: WarmupCooldownOption[];
  /** Mensajes del atleta sin leer, por asignación. */
  unreadByAssignment: Record<string, number>;
  /** Las escaleras de las celdas que usan las semanas, con su `incompleta` (ver `EscalerasResult`). */
  escalerasRes: EscalerasResult;
  /** Lo hecho (la actividad que la cumple) de cada sesión, por id; sin entrada = sin actividad (`estadoDelHecho`). */
  hechoPorAsignacion: Record<string, ActividadHecha>;
  /** Lo que viene del plan de un grupo (marcas de cada sesión, cambios, lápidas…). */
  vinculoDelGrupo: VinculoDelPlan;
}

/** Una pieza de calentamiento o vuelta a la calma tal como la lee `workout_sessions`. */
export interface FilaDePieza {
  id: string;
  name: string;
  piece_kind?: string | null;
  total_duration_estimate_s: number | null;
  /** `workout_sessions.historical_uses`, si se pidió. */
  historical_uses?: number | null;
  disciplines: { code: string } | Array<{ code: string }> | null;
}

/**
 * La fila de una pieza → la opción del selector. UNA vez: la usan la semana
 * editable (aquí) y el detalle del bloque de la biblioteca
 * (`app/(app)/library/blocks/[blockId]/page.tsx`, que además pide las veces
 * que él la escribió).
 */
export function aOpcionDePieza(row: FilaDePieza): WarmupCooldownOption {
  const disc = Array.isArray(row.disciplines) ? (row.disciplines[0] ?? null) : row.disciplines;
  return {
    id: row.id,
    name: row.name,
    piece_kind: row.piece_kind ?? null,
    discipline_code: disc?.code ?? "",
    total_duration_estimate_s: row.total_duration_estimate_s,
    ...(row.historical_uses !== undefined ? { veces_escrita: row.historical_uses } : {}),
  };
}

/**
 * Las piezas que el entrenador puede elegir, en dos listas. Mismo desajuste
 * que en /library/blocks/[blockId]: tras el split de 20260805190000 las piezas
 * del histórico se guardan como `preparation` / `activation`, y pedir solo
 * `warmup` dejaba fuera las 46 sembradas.
 */
async function leerPiezasDeCalentamientoYVueltaALaCalma(): Promise<{
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
}> {
  const supabase = await createClient();
  const [warmupRes, cooldownRes] = await Promise.all([
    supabase
      .from("workout_sessions")
      .select("id, name, piece_kind, total_duration_estimate_s, disciplines(code)")
      .in("piece_kind", ["warmup", "preparation", "activation"])
      .order("name"),
    supabase
      .from("workout_sessions")
      .select("id, name, total_duration_estimate_s, disciplines(code)")
      .eq("piece_kind", "cooldown")
      .order("name"),
  ]);
  return {
    warmupOptions: ((warmupRes.data ?? []) as FilaDePieza[]).map(aOpcionDePieza),
    cooldownOptions: ((cooldownRes.data ?? []) as FilaDePieza[]).map(aOpcionDePieza),
  };
}

/** Semanas por consulta: ≤ 8 objetivos de zona por semana, muy por debajo del tope de 1.000 filas de PostgREST. */
const SEMANAS_POR_LOTE = 25;

/**
 * De las semanas `microcycleIds`, las que la máquina puede completar: las que
 * tienen los objetivos de zona de la metodología (`microcycle_zone_targets`).
 * Sin ellos «Completar» / «Rellenar» se niega («No hay objetivos de zona»), y
 * un plan creado desde el mapa de temporada no tiene metodología. Una lectura
 * que falla devuelve TODAS: es lo que pintaba la pantalla antes de este filtro,
 * y el servidor sigue siendo quien se niega.
 */
export async function fetchSemanasQueSePuedenCompletar(microcycleIds: readonly string[]): Promise<string[]> {
  if (microcycleIds.length === 0) return [];
  const supabase = await createClient();
  const lotes: string[][] = [];
  for (let i = 0; i < microcycleIds.length; i += SEMANAS_POR_LOTE) lotes.push(microcycleIds.slice(i, i + SEMANAS_POR_LOTE) as string[]);
  const lecturas = await Promise.all(
    lotes.map((ids) => supabase.from("microcycle_zone_targets").select("microcycle_id").in("microcycle_id", ids)),
  );
  const con = new Set<string>();
  for (const r of lecturas) {
    if (r.error) {
      console.error("[fetchSemanasQueSePuedenCompletar]", r.error);
      return [...microcycleIds];
    }
    for (const fila of (r.data ?? []) as Array<{ microcycle_id: string }>) con.add(fila.microcycle_id);
  }
  return [...con];
}

/**
 * El contexto de las semanas `semanas` del plan `planId` de `athleteId`. Las
 * semanas hacen falta para dos lecturas por tramos (lo hecho de cada sesión y
 * las escaleras de las celdas que usan): UNA lectura por plan, nunca una por
 * sesión.
 */
export async function cargarContextoDeSemana(
  planId: string,
  athleteId: string,
  semanas: readonly MicrocycleRow[],
): Promise<ContextoDeSemana> {
  const supabase = await createClient();
  const asignaciones = semanas.flatMap((s) => s.assignments);

  const [userSessions, athleteZones, piezas, unreadByAssignment, escalerasRes, hechoPorAsignacion, vinculoDelGrupo] =
    await Promise.all([
      fetchUserSessions(),
      getAthleteZones(athleteId),
      leerPiezasDeCalentamientoYVueltaALaCalma(),
      // Mensajes del atleta sin leer, agrupados por asignación: UNA query sobre
      // el índice parcial `cam_unread_idx` para todo el plan (F0 de
      // docs/specs/comunicacion-coach-atleta/spec.md). Con la migración sin
      // aplicar devuelve `{}` y las semanas se pintan igual que siempre.
      fetchUnreadMapForPlan(supabase, athleteId),
      // LAS ESCALERAS de todas las celdas que las semanas referencian: UNA
      // lectura (troceada en lotes paralelos por el tope de 1.000 filas de
      // PostgREST), nunca una por sesión. Alimentan el peldaño de cada entreno
      // en el detalle y la trayectoria del plan.
      fetchEscalerasDeCeldas(celdasDeSemanas(semanas)),
      // LO HECHO de cada sesión (actividad emparejada o casada por día y
      // deporte): dos lecturas, nunca lanza.
      fetchHechoPorAsignacion(supabase, athleteId, asignaciones),
      // PLAN DEL GRUPO: qué sesiones vienen del plan de su grupo, cuáles cambió
      // él (con lo que tenía el grupo), lápidas, conflictos y lo que revisar.
      // Fail-soft: sin la migración o sin grupo, el plan se pinta como siempre.
      leerVinculoDelPlanDelAtleta(supabase, planId),
    ]);

  return {
    userSessions,
    athleteZones,
    warmupOptions: piezas.warmupOptions,
    cooldownOptions: piezas.cooldownOptions,
    unreadByAssignment,
    escalerasRes,
    hechoPorAsignacion,
    vinculoDelGrupo,
  };
}
