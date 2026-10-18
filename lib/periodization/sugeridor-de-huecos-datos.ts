/**
 * sugeridor-de-huecos-datos.ts — el CARGADOR del sugeridor de huecos: lee de
 * la base todo lo que `sugerirParaElHueco` (puro) necesita y adorna las
 * sugerencias con lo que la pantalla enseña (título, objetivo, dosis, TSS).
 * SOLO LEE: aquí no se escribe nada.
 *
 * Reutiliza las lecturas que ya existen en vez de repetirlas:
 *  · `cargarEstructuraDelPlan` y `cargarIndiceDelCatalogo` (duplicar-semanas.ts)
 *    — la posición de cada semana en su bloque, si es descarga y su fase, con
 *    el MISMO criterio que «Duplicar y progresar», y el índice del catálogo
 *    con su cascada defensiva y su paginación;
 *  · `cargarHistorial` (registro-de-sugerencias.ts) para la regla (d);
 *  · `leerCasillas` (mapa-temporada/casillas-queries.ts) para la regla (0):
 *    la casilla del mapa del bloque de la semana (`cargarCasillasDelBloque`,
 *    fail-soft: si no se puede leer, no se inventa nada);
 *  · `leerDayPreferences` (day-preferences.ts) para la regla (S): la semana
 *    tipo del plan, qué es este día (`cargarSemanaTipoDelDia`, fail-soft) —
 *    o la del mesociclo si tiene la suya (el grupo, `leerSemanaTipoDelMesociclo`).
 *
 * Lo llama la acción `sugerenciasParaElHueco`
 * (app/(app)/periodization/[id]/planificador-actions.ts).
 */

import { cargarEstructuraDelPlan, cargarIndiceDelCatalogo } from "./duplicar-semanas";
import { dayOffsetInWeek, pasosRelativosDesdeLaBase } from "./duplicate-week";
import { isStrengthDoseTitle } from "./strength-volume";
import { cargarHistorial } from "./registro-de-sugerencias";
import { leerCasillas } from "./mapa-temporada/casillas-queries";
import { leerDayPreferences } from "./day-preferences";
import { leerSemanaTipoDelMesociclo } from "@/lib/grupos/por-mesociclo-queries";
import {
  casillasParaElSugeridor,
  diaDeLaSemanaTipo,
  type CasillasDelMapa,
  type DiaDeLaSemanaTipo,
} from "./sugeridor-de-huecos";
import type {
  CasillaDeLaFoto,
  ContextoDelHueco,
  SesionPuesta,
  Sugerencia,
  SugerenciasPorDisciplina,
} from "./sugeridor-de-huecos";
import { shiftIso } from "./utils";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

/** Lo que el cargador sabe del hueco, además del contexto puro. */
export interface DatosDelHueco {
  ctx: ContextoDelHueco;
  periodizationId: string;
  athleteId: string;
  microcycleId: string;
  weekStart: string;
  /** 1 = lunes … 7 = domingo. */
  diaSemana: number;
}

type Embed<T> = T | T[] | null | undefined;
function pick<T>(e: Embed<T>): T | null {
  if (e == null) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

interface FilaAsignacion {
  id: string;
  microcycle_id: string;
  scheduled_date: string;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  workouts: Embed<{ description: string | null }>;
  workout_sessions: Embed<{ name: string; disciplines: Embed<{ code: string }> }>;
}

/**
 * La casilla del mapa de temporada del bloque `mesocycleId`, para la regla (0)
 * del sugeridor. FAIL-SOFT: si la lectura falla, `null` (el sugeridor sigue
 * como sin mapa; no se inventa la casilla). La usan el atleta (aquí) y el
 * grupo (lib/grupos/sugeridor-del-grupo.ts).
 */
export async function cargarCasillasDelBloque(
  supabase: SupabaseLike,
  mesocycleId: string | null | undefined,
): Promise<CasillasDelMapa | null> {
  if (!mesocycleId) return null;
  const r = await leerCasillas(supabase, [mesocycleId]);
  if (r.error) {
    console.error("[cargarCasillasDelBloque]", r.error);
    return null;
  }
  return casillasParaElSugeridor(r.porBloque.get(mesocycleId));
}

/**
 * Qué es el día `dia` (1 = lunes) en la semana tipo del plan, para la regla
 * (S) del sugeridor. FAIL-SOFT: si la lectura falla, `null` (se sugiere como
 * sin semana tipo; no se inventa). La usan el atleta (aquí) y el grupo
 * (lib/grupos/sugeridor-del-grupo.ts).
 *
 * Con `mesocycleId` (el grupo, 18-oct-2026): si ese mesociclo tiene semana
 * tipo PROPIA, rige la suya (`leerSemanaTipoDelMesociclo`,
 * lib/grupos/por-mesociclo-queries.ts); si hereda —o falta su migración—, la
 * del plan, como siempre.
 */
export async function cargarSemanaTipoDelDia(
  supabase: SupabaseLike,
  periodizationId: string,
  dia: number,
  mesocycleId?: string | null,
): Promise<DiaDeLaSemanaTipo | null> {
  if (mesocycleId) {
    const delMeso = await leerSemanaTipoDelMesociclo(supabase, mesocycleId);
    if (!delMeso.ok) {
      console.error("[cargarSemanaTipoDelDia]", delMeso.error);
      return null;
    }
    if (delMeso.prefs) return diaDeLaSemanaTipo(delMeso.prefs, dia);
  }
  const r = await leerDayPreferences(supabase, periodizationId);
  if (!r.ok) {
    console.error("[cargarSemanaTipoDelDia]", r.error);
    return null;
  }
  return diaDeLaSemanaTipo(r.prefs, dia);
}

/**
 * Todo lo que hace falta para sugerir en (`microcycleId`, `fecha`). Error
 * legible si la semana no es de ese plan o la fecha no cae en ella.
 */
export async function cargarContextoDelHueco(
  supabase: SupabaseLike,
  args: { periodizationId: string; microcycleId: string; fecha: string },
): Promise<Resultado<DatosDelHueco>> {
  // 1. La semana, su bloque y el plan.
  const { data: micro, error: mErr } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id, mesocycles ( periodization_id, phase_id, periodizations ( athlete_id ) )")
    .eq("id", args.microcycleId)
    .maybeSingle();
  if (mErr) return { ok: false, error: "No he podido leer la semana." };
  const m = micro as {
    id: string;
    week_start: string;
    mesocycle_id: string;
    mesocycles: Embed<{ periodization_id: string; phase_id: number; periodizations: Embed<{ athlete_id: string }> }>;
  } | null;
  const meso = pick(m?.mesocycles);
  if (!m || !meso || meso.periodization_id !== args.periodizationId) {
    return { ok: false, error: "Esa semana no es de este plan." };
  }
  const athleteId = pick(meso.periodizations)?.athlete_id;
  if (!athleteId) return { ok: false, error: "No encuentro el atleta del plan." };
  const offset = dayOffsetInWeek(m.week_start, args.fecha);
  if (offset < 0 || offset > 6) return { ok: false, error: "Ese día no es de esa semana." };

  // 2. Estructura del plan (posición en el bloque, descarga, fase) — la de «Duplicar».
  const estructura = await cargarEstructuraDelPlan(supabase, args.periodizationId);
  if (!estructura) return { ok: false, error: "No he podido situar la semana en su bloque." };
  const ordenadas = estructura.semanas;
  const i = ordenadas.findIndex((s) => s.id === m.id);
  const anterior = i > 0 ? ordenadas[i - 1]! : null;
  const destino = estructura.destino(m.id, anterior?.week_start ?? m.week_start);
  if (!destino) return { ok: false, error: "No he podido situar la semana en su bloque." };

  // 3. Lecturas en paralelo: catálogo, traducciones, fase, Foto, niveles,
  //    sesiones de esta semana y de la anterior, historial.
  const microIds = anterior ? [m.id, anterior.id] : [m.id];
  const [index, discRes, zonasRes, nivelesRes, faseRes, rejillaRes, nivelesAtletaRes, asigRes, historial, mapaDelBloque, semanaTipo] =
    await Promise.all([
      cargarIndiceDelCatalogo(supabase),
      supabase.from("disciplines").select("id, code"),
      supabase.from("zones").select("id, code, discipline_id"),
      supabase.from("athlete_levels").select("id, n"),
      supabase.from("training_phases").select("id, code, name").eq("id", meso.phase_id).maybeSingle(),
      supabase
        .from("microcycle_zone_distribution")
        .select("zone_id, discipline_id, planned_sessions_count")
        .eq("microcycle_id", m.id),
      supabase.from("athlete_discipline_levels").select("discipline_id, level_id").eq("athlete_id", athleteId),
      supabase
        .from("workout_assignments")
        .select(
          "id, microcycle_id, scheduled_date, workout_id, session_id, custom_description, workouts ( description ), workout_sessions!workout_assignments_session_id_fkey ( name, disciplines ( code ) )",
        )
        .in("microcycle_id", microIds),
      cargarHistorial(supabase),
      cargarCasillasDelBloque(supabase, m.mesocycle_id),
      cargarSemanaTipoDelDia(supabase, args.periodizationId, offset + 1),
    ]);
  if (index.length === 0) return { ok: false, error: "No he podido leer tu biblioteca." };
  if (asigRes.error) return { ok: false, error: "No he podido leer lo que ya hay puesto." };

  const discCodigoPorId = new Map<number, string>();
  const disciplinaIdPorCodigo = new Map<string, number>();
  for (const d of (discRes.data ?? []) as Array<{ id: number; code: string }>) {
    discCodigoPorId.set(d.id, d.code);
    disciplinaIdPorCodigo.set(d.code, d.id);
  }
  const zonaIdPorCodigo = new Map<string, number>();
  const zonaPorId = new Map<number, { code: string; discipline_id: number }>();
  for (const z of (zonasRes.data ?? []) as Array<{ id: number; code: string; discipline_id: number }>) {
    zonaPorId.set(z.id, z);
    const dc = discCodigoPorId.get(z.discipline_id);
    if (dc) zonaIdPorCodigo.set(`${dc}|${z.code}`, z.id);
  }
  const nivelIdPorN = new Map<number, number>();
  const nivelNPorId = new Map<number, number>();
  for (const l of (nivelesRes.data ?? []) as Array<{ id: number; n: number }>) {
    nivelIdPorN.set(l.n, l.id);
    nivelNPorId.set(l.id, l.n);
  }
  const niveles: Partial<Record<string, number>> = {};
  for (const r of (nivelesAtletaRes.data ?? []) as Array<{ discipline_id: number; level_id: number | null }>) {
    const dc = discCodigoPorId.get(r.discipline_id);
    const n = r.level_id != null ? nivelNPorId.get(r.level_id) : undefined;
    if (dc && n != null) niveles[dc] = n;
  }

  const fase = (faseRes.data ?? null) as { code: string; name: string } | null;

  let rejilla: CasillaDeLaFoto[] | null = null;
  const filasRejilla = (rejillaRes.data ?? []) as Array<{
    zone_id: number;
    discipline_id: number;
    planned_sessions_count: number | null;
  }>;
  if (!rejillaRes.error && filasRejilla.length > 0) {
    rejilla = filasRejilla
      .map((r) => ({
        disciplina: discCodigoPorId.get(r.discipline_id) ?? "",
        zona: zonaPorId.get(r.zone_id)?.code ?? "",
        sesiones: r.planned_sessions_count ?? 0,
      }))
      .filter((c) => c.disciplina && c.zona);
  }

  // Cada sesión puesta, situada: disciplina y zona salen del índice del
  // catálogo (las mismas que usa el motor); una sesión de biblioteca lleva la
  // suya; la fuerza se reconoce por su forma (título de dosis).
  const bloquePorWorkout = new Map(index.map((r) => [r.workoutId, r] as const));
  const situar = (a: FilaAsignacion): SesionPuesta => {
    const b = a.workout_id != null ? bloquePorWorkout.get(a.workout_id) : undefined;
    const ses = pick(a.workout_sessions);
    const esFuerza = a.workout_id == null && a.session_id == null && isStrengthDoseTitle(a.custom_description);
    const disciplina = b ? (discCodigoPorId.get(b.disciplineId) ?? null) : (pick(ses?.disciplines)?.code ?? null);
    return {
      id: a.id,
      fecha: a.scheduled_date,
      disciplina: esFuerza ? "gimnasio" : disciplina,
      workoutId: a.workout_id,
      zona: b?.zoneCode ?? null,
      esFuerza,
      titulo: ses?.name ?? pick(a.workouts)?.description ?? a.custom_description ?? "Entreno",
    };
  };
  const filas = (asigRes.data ?? []) as FilaAsignacion[];
  const estaSemana = filas.filter((a) => a.microcycle_id === m.id).map(situar);
  const anteriorSemana = anterior ? filas.filter((a) => a.microcycle_id === anterior.id).map(situar) : [];
  const mismoDiaAnterior = shiftIso(args.fecha, -7);
  const anteriorMismoDia = anteriorSemana.filter((s) => s.fecha === mismoDiaAnterior);

  const ctx: ContextoDelHueco = {
    fecha: args.fecha,
    diaNombre: DIAS[offset]!,
    semana: {
      deload: destino.deload,
      phase: destino.phase,
      loadWeeksInBlock: destino.loadWeeksInBlock,
      weekInBlock: destino.weekInBlock,
      weeksInBlock: destino.weeksInBlock,
      pasosDesdeLaAnterior: anterior
        ? pasosRelativosDesdeLaBase(ordenadas, anterior.week_start, m.week_start)
        : 0,
      mismoBloqueQueLaAnterior: anterior != null && anterior.mesocycle_id === m.mesocycle_id,
      faseCodigo: fase?.code ?? "base",
      faseNombre: fase?.name ?? "Base",
    },
    anteriorMismoDia,
    anteriorSemana,
    estaSemana,
    rejilla,
    niveles,
    index,
    catalogo: { disciplinaIdPorCodigo, zonaIdPorCodigo, nivelIdPorN, nivelNPorId },
    historial,
    mapaDelBloque,
    semanaTipo,
  };

  return {
    ok: true,
    data: {
      ctx,
      periodizationId: args.periodizationId,
      athleteId,
      microcycleId: m.id,
      weekStart: m.week_start,
      diaSemana: offset + 1,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Lo que la pantalla enseña de cada sugerencia                                */
/* -------------------------------------------------------------------------- */

/** Una sugerencia lista para pintar. */
export interface SugerenciaParaPantalla extends Sugerencia {
  /** Id en el registro (`null` sin registro). */
  decisionId: string | null;
  /** La notación del entreno (o el título de la sesión que se copia). */
  descripcion: string;
  objetivo: string | null;
  duracionS: number | null;
  volumenM: number | null;
  tss: number | null;
}

export interface SugerenciasParaPantalla {
  disciplina: SugerenciasPorDisciplina["disciplina"];
  sugerencias: SugerenciaParaPantalla[];
  nota: string | null;
}

/** Adorna las sugerencias con la ficha de cada entreno (UNA lectura). */
export async function adornarSugerencias(
  supabase: SupabaseLike,
  ctx: ContextoDelHueco,
  porDisciplina: readonly SugerenciasPorDisciplina[],
): Promise<SugerenciasParaPantalla[]> {
  const ids = [
    ...new Set(porDisciplina.flatMap((d) => d.sugerencias.map((s) => s.workoutId).filter((x): x is number => x != null))),
  ];
  const ficha = new Map<
    number,
    { description: string; objetivo: string | null; dur: number | null; vol: number | null; tss: number | null }
  >();
  if (ids.length > 0) {
    const { data, error } = await supabase
      .from("workouts")
      .select("id, description, workout_blocks ( target_duration_seconds, target_volume_meters, estimated_tss, objectives ( name ) )")
      .in("id", ids);
    if (error) console.error("[adornarSugerencias] workouts", error.message);
    for (const w of (data ?? []) as Array<{
      id: number;
      description: string | null;
      workout_blocks: Embed<{
        target_duration_seconds: number | null;
        target_volume_meters: number | null;
        estimated_tss: number | string | null;
        objectives: Embed<{ name: string }>;
      }>;
    }>) {
      const b = pick(w.workout_blocks);
      const tss = b?.estimated_tss == null ? null : Number(b.estimated_tss);
      ficha.set(w.id, {
        description: w.description ?? "",
        objetivo: pick(b?.objectives)?.name ?? null,
        dur: b?.target_duration_seconds ?? null,
        vol: b?.target_volume_meters ?? null,
        tss: tss != null && Number.isFinite(tss) ? tss : null,
      });
    }
  }
  const tituloDeOrigen = new Map(ctx.anteriorSemana.map((s) => [s.id, s.titulo] as const));

  return porDisciplina.map((d) => ({
    disciplina: d.disciplina,
    nota: d.nota,
    sugerencias: d.sugerencias.map((s) => {
      const f = s.workoutId != null ? ficha.get(s.workoutId) : undefined;
      return {
        ...s,
        decisionId: null,
        descripcion: s.titulo ?? f?.description ?? (s.copiarDe ? (tituloDeOrigen.get(s.copiarDe) ?? "") : ""),
        objetivo: f?.objetivo ?? null,
        duracionS: f?.dur ?? null,
        volumenM: f?.vol ?? null,
        tss: f?.tss ?? null,
      };
    }),
  }));
}
