/**
 * foto-plan-puesto.ts — «LA FOTO SALE DE LO QUE HAS PUESTO»: las filas PLAN de
 * la Foto (km, h:mm y nº de sesiones por disciplina; sesiones y minutos por
 * zona) contadas desde los entrenos que hay colocados en el calendario de cada
 * semana (`workout_assignments`), no desde la rejilla del motor.
 *
 * POR QUÉ. Esas filas venían de `microcycle_plan_volume` y
 * `microcycle_zone_distribution`: el PRESUPUESTO que escribe «Rellenar foto»
 * (o el entrenador a mano). Es lo que el plan reserva, no lo que está puesto, y
 * nada lo recalcula al añadir, mover o borrar un entreno — la misma pantalla
 * decía «6 sesiones» y, un palmo más abajo, «Real 9». En la Foto de SOLO
 * LECTURA (`/periodization`, lo que el entrenador quiere de cada atleta) lo
 * que se enseña es lo que hay puesto; la rejilla del motor sigue siendo la de
 * la vista editable.
 *
 * QUÉ CUENTA, Y QUÉ NO (mejor sin medir que mal medido):
 *   · cada asignación del calendario suma 1 sesión a su disciplina y, por su
 *     zona titular (la del bloque del catálogo; sin ella, la zona que más dosis
 *     tiene en su estructura), 1 a esa zona;
 *   · los segundos son los del PLAN (`planned_duration_s`, la regla de
 *     `lib/workouts/assignment-duration.ts`); sin ellos, los del catálogo
 *     (`target_duration_seconds`) y, sin ellos, los de la estructura paso a
 *     paso si va por tiempo. Un entreno que solo va por metros (todo el nado)
 *     NO inventa horas: queda `planned_duration_s = null` si ninguno de la
 *     semana trae tiempo;
 *   · los metros son los del bloque (`target_volume_meters`) o, sin ellos, los
 *     de su estructura si va por distancia; la bici y la carrera por tiempo no
 *     inventan kilómetros;
 *   · los minutos por zona reparten los segundos de cada entreno en
 *     proporción a la dosis por zona de su estructura (`sessionZoneSplit`, la
 *     misma agregación que usa el TID); sin estructura, todo a la zona
 *     titular. Sin segundos, sin minutos;
 *   · una sesión compuesta (`session_id`) suma lo de cada segmento a la
 *     disciplina del segmento (un brick reparte) y cuenta UNA sesión, en la
 *     disciplina de la sesión;
 *   · la fuerza que siembra el motor (sin entreno ni sesión, con el título de
 *     dosis «3 x 5 … 1RM») cuenta como sesión de gimnasio, sin horas ni zona;
 *   · las propuestas de IA sin aceptar (`generated_status` pending o rejected)
 *     NO están puestas: no cuentan.
 *
 * PURO: sin BD ni reloj. Lo llama `fetch-foto-core.ts` (que trae las
 * asignaciones y alimenta `weeks[].plan_puesto`); lo pinta la Foto en modo
 * `soloLectura` (`components/periodization/periodization-foto.tsx`); lo prueba
 * `foto-plan-puesto.test.ts`.
 */

import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { sessionZoneSplit, type SessionZoneSplit } from "@/lib/workouts/session-zone-split";
import { isStrengthDoseTitle } from "./strength-volume";

/** Lo que se necesita del bloque del catálogo de un entreno. */
export interface BloqueDeAsignacion {
  structure?: unknown | null;
  zone_id?: number | null;
  target_duration_seconds?: number | null;
  target_volume_meters?: number | null;
  discipline_id?: number | null;
  disciplines?: { code: string } | null;
}

/** Una asignación del calendario, estructural: vale con la fila que lee `fetch-foto-core.ts`. */
export interface AsignacionPuesta {
  microcycle_id: string;
  planned_duration_s?: number | null;
  workout_id?: number | null;
  session_id?: string | null;
  custom_description?: string | null;
  /** `null` o `accepted` = puesta; `pending` y `rejected` = una propuesta sin aceptar. */
  generated_status?: string | null;
  workout_sessions?: {
    total_duration_estimate_s?: number | null;
    disciplines?: { code: string } | null;
    session_segments?: Array<{
      duration_seconds: number | null;
      volume_meters: number | null;
      disciplines: { code: string } | null;
      workouts: { structure?: unknown | null; workout_blocks: BloqueDeAsignacion | null } | null;
    }> | null;
  } | null;
  workouts?: { structure?: unknown | null; workout_blocks: BloqueDeAsignacion | null } | null;
}

export interface PlanPuestoDeDisciplina {
  /** Metros puestos; `null` = ningún entreno de la semana los trae. */
  planned_distance_m: number | null;
  /** Segundos puestos; `null` = ningún entreno de la semana trae tiempo. */
  planned_duration_s: number | null;
  planned_sessions_count: number;
}

export interface PlanPuestoDeSemana {
  por_disciplina: Record<string, PlanPuestoDeDisciplina>;
  /** Por código de zona (`Z1`…`Z8`): sesiones y minutos por disciplina. */
  por_zona: Record<string, { sessions_by_discipline: Record<string, number>; minutes_by_discipline: Record<string, number> }>;
}

const SIN_DOSIS = new Set(["pending", "rejected"]);

interface Dosis {
  disciplina: string;
  segundos: number | null;
  metros: number | null;
  /** Fracción (0..1) de la dosis en cada zona; no suma 1 si hay pasos sin zona. */
  fracciones: Map<string, number>;
  /** La zona donde cuenta la sesión; `null` = ninguna se pudo decir. */
  titular: string | null;
}

function positivo(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v > 0 ? v : null;
}

function repartoDe(structure: unknown): SessionZoneSplit | null {
  if (!structure || !isValidStructure(structure)) return null;
  const s = sessionZoneSplit(structure as WorkoutStructure);
  return s.total > 0 ? s : null;
}

/** La zona con más dosis (la primera si empatan). */
function zonaDominante(fracciones: ReadonlyMap<string, number>): string | null {
  let mejor: string | null = null;
  let max = 0;
  for (const [z, f] of fracciones) {
    if (f > max) {
      mejor = z;
      max = f;
    }
  }
  return mejor;
}

/** La dosis de UN entreno (un bloque del catálogo con su estructura): segundos, metros y zonas. */
function dosisDeEntreno(args: {
  disciplina: string;
  segundosDelPlan: number | null;
  segundosDelSegmento?: number | null;
  metrosDelSegmento?: number | null;
  structure: unknown;
  bloque: BloqueDeAsignacion | null;
  zonaDe: (zoneId: number) => string | null;
}): Dosis {
  const { bloque } = args;
  const reparto = repartoDe(args.structure) ?? repartoDe(bloque?.structure);
  const segundos =
    positivo(args.segundosDelPlan) ??
    positivo(args.segundosDelSegmento) ??
    positivo(bloque?.target_duration_seconds) ??
    (reparto?.unit === "duration_s" ? positivo(reparto.total) : null);
  const metros =
    positivo(args.metrosDelSegmento) ??
    positivo(bloque?.target_volume_meters) ??
    (reparto?.unit === "distance_m" ? positivo(reparto.total) : null);
  const delBloque = bloque?.zone_id != null ? args.zonaDe(bloque.zone_id) : null;

  const fracciones = new Map<string, number>();
  if (reparto) {
    for (const [z, v] of reparto.byZone) fracciones.set(z, v / reparto.total);
  } else if (delBloque) {
    fracciones.set(delBloque, 1);
  }
  return { disciplina: args.disciplina, segundos, metros, fracciones, titular: delBloque ?? zonaDominante(fracciones) };
}

/** Las dosis de una asignación (una por entreno o por segmento) y la disciplina y zona donde cuenta como sesión. */
function dosisDeAsignacion(
  a: AsignacionPuesta,
  zonaDe: (zoneId: number) => string | null,
): { dosis: Dosis[]; sesion: { disciplina: string; zona: string | null } } | null {
  const sesion = a.workout_sessions ?? null;
  const delSesion = sesion?.disciplines?.code ?? null;

  // Una sesión compuesta: cada segmento a su disciplina; cuenta una sesión.
  const segmentos = sesion?.session_segments ?? [];
  if (sesion && segmentos.length > 0) {
    const dosis = segmentos
      .map((s) => {
        const disciplina = s.disciplines?.code ?? delSesion;
        if (!disciplina) return null;
        const bloque = s.workouts?.workout_blocks ?? null;
        return dosisDeEntreno({
          disciplina,
          segundosDelPlan: null,
          segundosDelSegmento: s.duration_seconds,
          metrosDelSegmento: s.volume_meters,
          structure: s.workouts?.structure ?? bloque?.structure,
          bloque,
          zonaDe,
        });
      })
      .filter((d): d is Dosis => d != null);
    const disciplina = delSesion ?? dosis[0]?.disciplina ?? null;
    if (!disciplina) return null;
    // La zona donde cuenta: la del segmento con más tiempo (el primero si ninguno lo trae).
    const principal = [...dosis].sort((x, y) => (y.segundos ?? 0) - (x.segundos ?? 0)).find((d) => d.titular != null);
    return { dosis, sesion: { disciplina, zona: principal?.titular ?? null } };
  }

  // Una sesión compuesta sin segmentos leídos: su duración entera, a su disciplina.
  if (sesion && delSesion) {
    const segundos = positivo(a.planned_duration_s) ?? positivo(sesion.total_duration_estimate_s);
    return { dosis: [{ disciplina: delSesion, segundos, metros: null, fracciones: new Map(), titular: null }], sesion: { disciplina: delSesion, zona: null } };
  }

  // Un entreno directo del catálogo.
  const entreno = a.workouts ?? null;
  if (entreno) {
    const bloque = entreno.workout_blocks ?? null;
    const disciplina = bloque?.disciplines?.code ?? delSesion;
    if (!disciplina) return null;
    const d = dosisDeEntreno({
      disciplina,
      segundosDelPlan: a.planned_duration_s ?? null,
      structure: entreno.structure ?? bloque?.structure,
      bloque,
      zonaDe,
    });
    return { dosis: [d], sesion: { disciplina, zona: d.titular } };
  }

  // La fuerza del motor: sin entreno ni sesión, con su título de dosis.
  if ((a.workout_id ?? null) == null && (a.session_id ?? null) == null && isStrengthDoseTitle(a.custom_description)) {
    return { dosis: [], sesion: { disciplina: "gimnasio", zona: null } };
  }
  return null;
}

/**
 * Lo puesto en cada semana, por `microcycle_id`. `zonaDe` traduce `zone_id` al
 * código (`Z4`); una semana sin asignaciones contadas no aparece en el mapa.
 */
export function planPuestoPorSemana(
  asignaciones: readonly AsignacionPuesta[],
  zonaDe: (zoneId: number) => string | null,
): Map<string, PlanPuestoDeSemana> {
  const out = new Map<string, PlanPuestoDeSemana>();
  for (const a of asignaciones) {
    if (a.generated_status != null && SIN_DOSIS.has(a.generated_status)) continue;
    const r = dosisDeAsignacion(a, zonaDe);
    if (!r) continue;
    let semana = out.get(a.microcycle_id);
    if (!semana) {
      semana = { por_disciplina: {}, por_zona: {} };
      out.set(a.microcycle_id, semana);
    }

    const sumaA = (disciplina: string): PlanPuestoDeDisciplina =>
      (semana.por_disciplina[disciplina] ??= { planned_distance_m: null, planned_duration_s: null, planned_sessions_count: 0 });

    for (const d of r.dosis) {
      const p = sumaA(d.disciplina);
      if (d.segundos != null) p.planned_duration_s = (p.planned_duration_s ?? 0) + d.segundos;
      if (d.metros != null) p.planned_distance_m = (p.planned_distance_m ?? 0) + d.metros;
      if (d.segundos != null) {
        for (const [z, f] of d.fracciones) {
          const zona = (semana.por_zona[z] ??= { sessions_by_discipline: {}, minutes_by_discipline: {} });
          zona.minutes_by_discipline[d.disciplina] = (zona.minutes_by_discipline[d.disciplina] ?? 0) + (d.segundos * f) / 60;
        }
      }
    }
    sumaA(r.sesion.disciplina).planned_sessions_count += 1;
    if (r.sesion.zona) {
      const zona = (semana.por_zona[r.sesion.zona] ??= { sessions_by_discipline: {}, minutes_by_discipline: {} });
      zona.sessions_by_discipline[r.sesion.disciplina] = (zona.sessions_by_discipline[r.sesion.disciplina] ?? 0) + 1;
    }
  }

  // Los minutos, enteros (como en la rejilla); sin dejar ceros que se lean como medida.
  for (const semana of out.values()) {
    for (const zona of Object.values(semana.por_zona)) {
      for (const [d, m] of Object.entries(zona.minutes_by_discipline)) {
        const r = Math.round(m);
        if (r > 0) zona.minutes_by_discipline[d] = r;
        else delete zona.minutes_by_discipline[d];
      }
    }
  }
  return out;
}
