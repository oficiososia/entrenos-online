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
import {
  analyzeMicrocycle,
  type CoachingSuggestion,
  type EventType,
  type MicrocycleAnalysisInput,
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
 * Extrae los pares (zona, duración) de UNA asignación. Para un workout simple
 * es un único par; para una sesión compuesta, uno por segmento con workout.
 * La duración prioriza la del bloque/segmento; si no hay, devuelve 0 (no se
 * puede atribuir tiempo a una banda y se contará como "unknown" si tampoco hay
 * volumen).
 */
function zoneDurationsOf(a: AssignmentRow): ZoneDuration[] {
  // Sesión compuesta → un par por segmento.
  if (a.session) {
    return a.session.segments.map((seg) => {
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

/** Volumen total (m) y duración total (s) de una asignación. */
function loadOf(a: AssignmentRow): { volume_m: number; duration_s: number } {
  if (a.session) {
    let volume = 0;
    let duration = 0;
    for (const seg of a.session.segments) {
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
 * duración, agregando segmentos en sesiones compuestas), las cargas semanales
 * adyacentes (para el delta de sobrecarga y la detección de descarga), la fase
 * y el contexto del evento, y llama a `analyzeMicrocycle` (regla pura).
 *
 * Devuelve solo los microciclos con AL MENOS una sugerencia, en orden
 * cronológico. Devuelve `[]` si la periodización no existe o no es accesible.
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

  const out: MicrocycleSuggestions[] = [];

  for (let i = 0; i < flat.length; i += 1) {
    const m = flat[i];
    const previous = i > 0 ? flat[i - 1].load : null;
    // Ventana de hasta 4 semanas hasta (incluida) la actual.
    const recentLoads = flat.slice(Math.max(0, i - 3), i + 1).map((f) => f.load);

    const analysisInput: MicrocycleAnalysisInput = {
      microcycleId: m.microcycleId,
      zoneBands: m.bands,
      currentLoad: m.load,
      previousLoad: previous,
      recentLoads,
      phaseCode: m.phaseCode,
      eventType,
      weeksToEvent: weeksToEvent(m.weekStart, eventDate),
    };

    const suggestions = analyzeMicrocycle(analysisInput);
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
