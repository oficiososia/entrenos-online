import "server-only";

import {
  fetchPeriodizationById,
  type AssignmentRow,
  type MicrocycleRow,
  type PeriodizationDetail,
} from "@/lib/periodization/queries";
import { fetchGoalEventsByAthlete } from "@/lib/periodization/goal-events-queries";
import { parseDate } from "@/lib/periodization/utils";
import { createClient } from "@/lib/supabase/server";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import {
  analyzeMicrocycle,
  analyzeSessionSpikes,
  sortSuggestionsBySeverity,
  RECOVERY_LOOKAHEAD_WEEKS,
  type CoachingSuggestion,
  type EventType,
  type MicrocycleAnalysisInput,
  type PlannedSessionLoad,
  type WeeklyLoad,
  type ZoneTimeBands,
} from "@/lib/coaching/principles";

/* -------------------------------------------------------------------------- */
/* Resultado por microciclo                                                   */
/* -------------------------------------------------------------------------- */

export interface MicrocycleSuggestions {
  microcycleId: string;
  weekStart: string;
  /** Nombre de fase del mesociclo (para mostrar contexto). */
  phaseName: string;
  suggestions: CoachingSuggestion[];
}

/* -------------------------------------------------------------------------- */
/* Helpers de clasificación de zonas                                          */
/* -------------------------------------------------------------------------- */

/**
 * Clasifica un código de zona "Z1".."Z8" en la banda usada por la polarización:
 *   - Z1-Z2 → "low"   (recuperación + aeróbico base)
 *   - Z3    → "mid"   (tempo)
 *   - Z4+   → "high"  (umbral y por encima)
 * Devuelve `null` si el código no es reconocible.
 */
function zoneBand(zoneCode: string | null | undefined): "low" | "mid" | "high" | null {
  if (!zoneCode) return null;
  const m = /^Z(\d+)$/i.exec(zoneCode.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  if (n <= 2) return "low";
  if (n === 3) return "mid";
  if (n >= 4) return "high";
  return null;
}

interface ZoneDuration {
  zoneCode: string | null;
  durationSeconds: number;
}

/**
 * Los segmentos que cuentan aquí son los EFECTIVOS
 * (`assignmentEffectiveSegments`, lib/workouts/assignment-segments.ts): si el
 * coach sustituyó el calentamiento y/o la vuelta a la calma
 * (`override_warmup_session_id` / `override_cooldown_session_id`), lo que el
 * atleta va a hacer son los segmentos del override, NO los de la sesión de
 * catálogo.
 *
 * Este panel analiza el plan REAL, así que tiene que ver lo mismo que el
 * detalle en pantalla y que el export a TrainingPeaks / `.zwo`. Sin esto, un
 * calentamiento sustituido (p. ej. 20' Z1 → 10' Z2) dejaba el reparto por zona
 * y la carga semanal contando la pieza vieja, y el coach leía avisos de
 * polarización / sobrecarga que no correspondían a la sesión asignada.
 *
 * No hace falta tocar la consulta: `fetchPeriodizationById` (la misma que usa
 * `lib/export/export-queries.ts`) ya resuelve `override_warmup_session` /
 * `override_cooldown_session` con sus `session_segments`.
 *
 * Extrae los pares (zona, duración) de UNA asignación. Para un workout simple
 * es un único par; para una sesión compuesta, uno por segmento efectivo con
 * workout. La duración prioriza la del bloque/segmento; si no hay, devuelve 0
 * (no se puede atribuir tiempo a una banda y se contará como "unknown" si
 * tampoco hay volumen).
 *
 * Exportada solo para el test colocado (`analysis-queries.test.ts`): la API
 * pública de este módulo es `getMicrocycleSuggestions`.
 */
export function zoneDurationsOf(a: AssignmentRow): ZoneDuration[] {
  // Sesión compuesta → un par por segmento.
  if (a.session) {
    return assignmentEffectiveSegments(a).map((seg) => {
      const block = seg.workout?.block ?? null;
      const duration =
        seg.duration_seconds ?? block?.target_duration_seconds ?? 0;
      return {
        zoneCode: block?.zone_code ?? null,
        durationSeconds: duration ?? 0,
      };
    });
  }

  // Workout simple.
  const block = a.workout?.block ?? null;
  return [
    {
      zoneCode: block?.zone_code ?? null,
      durationSeconds: block?.target_duration_seconds ?? 0,
    },
  ];
}

/**
 * Volumen total (m) y duración total (s) de una asignación — sobre los
 * segmentos EFECTIVOS (ver `zoneDurationsOf`).
 *
 * Exportada solo para el test colocado.
 */
export function loadOf(a: AssignmentRow): {
  volume_m: number;
  duration_s: number;
} {
  if (a.session) {
    let volume = 0;
    let duration = 0;
    for (const seg of assignmentEffectiveSegments(a)) {
      const block = seg.workout?.block ?? null;
      volume += seg.volume_meters ?? block?.target_volume_meters ?? 0;
      duration += seg.duration_seconds ?? block?.target_duration_seconds ?? 0;
    }
    return { volume_m: volume, duration_s: duration };
  }
  const block = a.workout?.block ?? null;
  return {
    volume_m: block?.target_volume_meters ?? 0,
    duration_s: block?.target_duration_seconds ?? 0,
  };
}

/**
 * Código de disciplina de una asignación — sesión compuesta usa la disciplina
 * de la sesión (`workout_sessions.discipline_id`); workout simple usa la del
 * bloque de catálogo. `null` si no hay ninguna resoluble (p.ej. una asignación
 * de solo `custom_description`, sin workout/sesión enlazados): esa asignación
 * no puede compararse por disciplina y se excluye del guardarraíl de pico de
 * sesión (`analyzeSessionSpikes`/`flattenSessionLoads`).
 */
function disciplineOf(a: AssignmentRow): string | null {
  if (a.session) return a.session.discipline.code || null;
  const block = a.workout?.block ?? null;
  return block?.disc_code || null;
}

/* -------------------------------------------------------------------------- */
/* Construcción de la entrada de análisis por microciclo                      */
/* -------------------------------------------------------------------------- */

interface FlatMicro {
  microcycleId: string;
  weekStart: string;
  phaseCode: string;
  phaseName: string;
  bands: ZoneTimeBands;
  load: WeeklyLoad;
}

/** Aplana los microciclos del plan (en orden cronológico) con sus agregados. */
function flattenMicrocycles(p: PeriodizationDetail): FlatMicro[] {
  const flat: FlatMicro[] = [];

  for (const meso of p.mesocycles) {
    for (const mc of meso.microcycles as MicrocycleRow[]) {
      const bands: ZoneTimeBands = {
        low_s: 0,
        mid_s: 0,
        high_s: 0,
        unknown_s: 0,
      };
      let volume = 0;
      let duration = 0;

      for (const a of mc.assignments) {
        const l = loadOf(a);
        volume += l.volume_m;
        duration += l.duration_s;

        for (const zd of zoneDurationsOf(a)) {
          const band = zoneBand(zd.zoneCode);
          if (band === null || zd.durationSeconds <= 0) {
            bands.unknown_s += zd.durationSeconds > 0 ? zd.durationSeconds : 0;
            continue;
          }
          if (band === "low") bands.low_s += zd.durationSeconds;
          else if (band === "mid") bands.mid_s += zd.durationSeconds;
          else bands.high_s += zd.durationSeconds;
        }
      }

      flat.push({
        microcycleId: mc.id,
        weekStart: mc.week_start,
        phaseCode: meso.phase.code,
        phaseName: meso.phase.name,
        bands,
        load: {
          week_start: mc.week_start,
          total_volume_m: volume,
          total_duration_s: duration,
          sessions: mc.assignments.length,
        },
      });
    }
  }

  // Orden cronológico estable por semana.
  flat.sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  return flat;
}

/**
 * Aplana TODAS las asignaciones del plan (todas las semanas, sin la ventana de
 * 4 que usa `flattenMicrocycles`) a `PlannedSessionLoad[]` para el guardarraíl
 * de pico de sesión individual (`analyzeSessionSpikes`, señal
 * `pico_sesion_individual`, backlog Review 2.0 #3): necesita ver hasta 30 días
 * de calendario hacia atrás, que puede cruzar la frontera de
 * microciclo/mesociclo, así que no puede acotarse a una única semana.
 *
 * Reutiliza `loadOf` (misma noción de carga que ya usa este motor para las
 * cargas semanales de `ruleProgressiveOverload`: duración preferida, volumen
 * si no hay duración) — un solo criterio de "carga" dentro de este panel, en
 * vez de mezclar con TSS planeado (columna `planned_tss`, existe en BD pero
 * este motor no la lee hoy; introducirla aquí crearía dos nociones de carga
 * incoherentes entre sí dentro del mismo panel de avisos).
 *
 * Asignaciones sin disciplina resoluble se excluyen (no se puede comparar
 * "misma disciplina"); asignaciones sin carga estimable quedan con
 * `load: null` y las excluye `analyzeSessionSpikes` (skip silencioso).
 *
 * OJO: este aplanado ve SOLO el plan (no hay datos reales de Strava aquí), así
 * que en las primeras semanas de una periodización la ventana de 30 días del
 * guardarraíl está truncada por la fecha de inicio del plan. Eso NO es un
 * historial corto: es ausencia de datos, y `analyzeSessionSpikes` se abstiene
 * en vez de comparar contra la nada (ver sus constantes de suficiencia).
 */
function flattenSessionLoads(p: PeriodizationDetail): PlannedSessionLoad[] {
  const out: PlannedSessionLoad[] = [];

  for (const meso of p.mesocycles) {
    for (const mc of meso.microcycles as MicrocycleRow[]) {
      for (const a of mc.assignments) {
        const disciplineCode = disciplineOf(a);
        if (!disciplineCode) continue;

        const l = loadOf(a);
        // La carga es duración si la hay y volumen si no — dos ESCALAS
        // distintas. Se etiqueta la unidad para que `analyzeSessionSpikes` no
        // compare segundos con metros (un "+215%" sin significado).
        const load =
          l.duration_s > 0 ? l.duration_s : l.volume_m > 0 ? l.volume_m : null;
        const loadUnit: "duration_s" | "volume_m" | undefined =
          l.duration_s > 0 ? "duration_s" : l.volume_m > 0 ? "volume_m" : undefined;

        out.push({
          assignmentId: a.id,
          microcycleId: mc.id,
          date: a.scheduled_date,
          disciplineCode,
          load,
          loadUnit,
        });
      }
    }
  }

  return out;
}

/** Semanas (enteras, hacia arriba) desde `weekStart` hasta `eventDate`. */
function weeksToEvent(
  weekStart: string,
  eventDate: string | null,
): number | null {
  if (!eventDate) return null;
  const start = parseDate(weekStart).getTime();
  const event = parseDate(eventDate).getTime();
  if (event < start) return 0;
  const weeks = Math.ceil((event - start) / (7 * 86_400_000));
  return Math.max(0, weeks);
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Analiza TODOS los microciclos de una periodización y devuelve sus
 * sugerencias. Reúne la distribución de zonas (de `block.zone_code` +
 * duración, agregando los segmentos EFECTIVOS —con el override de
 * calentamiento / vuelta a la calma aplicado— en sesiones compuestas), las cargas semanales
 * adyacentes (para el delta de sobrecarga y la detección de descarga), la fase
 * y el contexto del evento, y llama a `analyzeMicrocycle` (regla pura).
 *
 * Devuelve solo los microciclos con AL MENOS una sugerencia, en orden
 * cronológico. Devuelve `[]` si la periodización no existe o no es accesible.
 *
 * Incluye también el guardarraíl de pico de sesión individual
 * (`analyzeSessionSpikes`, señal `pico_sesion_individual`): sus sugerencias se
 * agrupan por microciclo y se fusionan con las de `analyzeMicrocycle` de esa
 * misma semana, re-ordenadas juntas por severidad — mismo panel, mismo
 * formato/fuente que el resto de sugerencias de este motor.
 */
export async function getMicrocycleSuggestions(
  periodizationId: string,
): Promise<MicrocycleSuggestions[]> {
  const p = await fetchPeriodizationById(periodizationId);
  if (!p) return [];

  const flat = flattenMicrocycles(p);
  // Fetch goal event linked to this periodization (priority A first, then any)
  const supabase = await createClient();
  const allGoalEvents = await fetchGoalEventsByAthlete(supabase, p.athlete.id);
  const linkedEvent = allGoalEvents.find((e) => e.periodization_id === periodizationId)
    ?? allGoalEvents.find((e) => e.priority === "A") ?? null;
  const eventType = (linkedEvent?.distance ?? null) as EventType;
  const eventDate = linkedEvent?.event_date ?? null;

  // Pico de sesión individual: agrupado por microciclo para fusionarse abajo.
  const sessionSpikesByMicro = new Map<string, CoachingSuggestion[]>();
  for (const { microcycleId, suggestion } of analyzeSessionSpikes(
    flattenSessionLoads(p),
  )) {
    const arr = sessionSpikesByMicro.get(microcycleId) ?? [];
    arr.push(suggestion);
    sessionSpikesByMicro.set(microcycleId, arr);
  }

  const out: MicrocycleSuggestions[] = [];

  for (let i = 0; i < flat.length; i += 1) {
    const m = flat[i];
    const previous = i > 0 ? flat[i - 1].load : null;
    // Ventana de hasta 4 semanas hasta (incluida) la actual.
    const recentLoads = flat.slice(Math.max(0, i - 3), i + 1).map((f) => f.load);
    // Ventana HACIA ADELANTE: sin ella, `ruleRecovery` pedía programar una
    // descarga que ya estaba programada la semana siguiente.
    const upcomingWeeks = flat
      .slice(i + 1, i + 1 + RECOVERY_LOOKAHEAD_WEEKS)
      .map((f) => ({ load: f.load, phaseCode: f.phaseCode }));

    const analysisInput: MicrocycleAnalysisInput = {
      microcycleId: m.microcycleId,
      zoneBands: m.bands,
      currentLoad: m.load,
      previousLoad: previous,
      // Fase de la semana previa: si fue de descarga no sirve como base del
      // delta de sobrecarga (subir tras una descarga es lo que toca).
      previousPhaseCode: i > 0 ? flat[i - 1].phaseCode : null,
      recentLoads,
      upcomingWeeks,
      phaseCode: m.phaseCode,
      eventType,
      weeksToEvent: weeksToEvent(m.weekStart, eventDate),
    };

    const suggestions = sortSuggestionsBySeverity([
      ...analyzeMicrocycle(analysisInput),
      ...(sessionSpikesByMicro.get(m.microcycleId) ?? []),
    ]);
    if (suggestions.length === 0) continue;

    out.push({
      microcycleId: m.microcycleId,
      weekStart: m.weekStart,
      phaseName: m.phaseName,
      suggestions,
    });
  }

  return out;
}
