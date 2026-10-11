/**
 * Carga de una periodización y cálculo de las sugerencias de coaching por
 * microciclo (`getMicrocycleSuggestions`), con sus helpers de carga y de tipo
 * de microciclo. Las reglas puras están en `lib/coaching/principles`.
 *
 * Lo llaman `app/(app)/periodization/[id]/page.tsx` y
 * `components/periodization/coaching-suggestions.tsx`.
 */
import "server-only";

import {
  fetchPeriodizationById,
  type AssignmentRow,
  type MicrocycleRow,
  type PeriodizationDetail,
} from "@/lib/periodization/queries";
import { fetchCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";
import { fetchGoalEventsByAthlete } from "@/lib/periodization/goal-events-queries";
import { selectPlanLinkedEvent } from "@/lib/periodization/resolve-target-event";
import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import { resolveWeekPlansByMicrocycle } from "@/lib/periodization/mesocycle-progression";
import { parseDate } from "@/lib/periodization/utils";
import { createClient } from "@/lib/supabase/server";
import { assignmentEffectiveSegments } from "@/lib/workouts/assignment-segments";
import { segundosDelEntrenoDirecto } from "@/lib/workouts/assignment-duration";
import { isValidStructure } from "@/lib/workouts/structure";
import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import {
  sessionDisciplineSplit,
  type BrickSegmentInput,
} from "@/lib/workouts/brick-split";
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
 * mono-zona es un único par; para una sesión compuesta, uno por segmento
 * efectivo con workout. Cuando el workout trae una `structure` MULTI-ZONA (un
 * main `Z3-Z5`, un `30x50 Z3-Z4`, o una RAMPA `Z2-Z4`), el par se ABRE en uno
 * por zona: la duración real del bloque se reparte en proporción al split de la
 * structure (`zoneDurationsForStructure` → `sessionZoneSplit`), en vez de
 * atribuirse toda a la zona titular `block.zone_code`. Un workout mono-zona (o
 * sin structure) da EXACTAMENTE lo mismo que antes (no regresión). La duración
 * prioriza la del bloque/segmento; si no hay, devuelve 0 (no se puede atribuir
 * tiempo a una banda y se contará como "unknown" si tampoco hay volumen).
 *
 * Exportada solo para el test colocado (`analysis-queries.test.ts`): la API
 * pública de este módulo es `getMicrocycleSuggestions`.
 */
export function zoneDurationsOf(a: AssignmentRow): ZoneDuration[] {
  // Sesión compuesta → uno o VARIOS pares por segmento (varios si su workout
  // trae una structure multi-zona; ver `zoneDurationsForStructure`).
  if (a.session) {
    return assignmentEffectiveSegments(a).flatMap((seg) => {
      const block = seg.workout?.block ?? null;
      const duration =
        seg.duration_seconds ?? block?.target_duration_seconds ?? 0;
      // La estructura del segmento: la del workout de catálogo o —en los tramos
      // SINTÉTICOS de la rampa (puente/piso/bajada), que no tienen workout— la
      // proyectada en `seg.structure`. La zona titular de fallback sale del
      // bloque; si el segmento es sintético (sin bloque) cae a `null` y la zona
      // real la aporta el split de su propia estructura.
      const structure = seg.workout?.structure ?? seg.structure ?? null;
      return zoneDurationsForStructure(
        structure,
        duration ?? 0,
        block?.zone_code ?? null,
      );
    });
  }

  // Workout simple.
  const block = a.workout?.block ?? null;
  return zoneDurationsForStructure(
    a.workout?.structure ?? null,
    // Ídem: la duración del plan manda, y el reparto multi-zona se hace sobre
    // ELLA — si el plan recortó la sesión, el tiempo en zona se recorta igual.
    segundosDelEntrenoDirecto(a),
    block?.zone_code ?? null,
  );
}

/**
 * Pares (zona, duración) de UN workout, mirando su `structure` para el reparto
 * multi-zona:
 *
 * - Si el workout NO tiene structure válida, o su reparto por zona es mono-zona
 *   (una sola zona con dosis), devuelve UN par con la zona titular del bloque y
 *   la duración total — IDÉNTICO a como se contaba antes (no regresión).
 * - Si la structure es multi-zona (un main `Z3-Z5`, un `30x50 Z3-Z4`, o una
 *   RAMPA `Z2-Z4`), reparte la `durationSeconds` REAL del segmento/bloque en
 *   PROPORCIÓN al split de la structure (`sessionZoneSplit`). Así el número
 *   absoluto sigue viniendo del plan (duración del bloque), pero el % por zona
 *   viene de la verdad paso-a-paso, no del escalar `block.zone_code`.
 *
 * La dosis SIN zona declarable de la structure (`split.unknown`) se atribuye a
 * la zona titular del bloque si la hay (los pasos mudos de una celda "Z4"
 * heredan su zona, coherente con `inferTargetZone`/`hardness`), y solo cae a
 * `null` (banda "unknown" del TID) si el bloque tampoco tiene zona.
 */
function zoneDurationsForStructure(
  structure: unknown | null,
  durationSeconds: number,
  blockZoneCode: string | null,
): ZoneDuration[] {
  // Sin structure o sin duración que repartir → comportamiento escalar previo.
  if (durationSeconds <= 0 || !isValidStructure(structure)) {
    return [{ zoneCode: blockZoneCode, durationSeconds }];
  }

  const split = sessionZoneSplit(structure);

  // Structure sin dosis alguna (p. ej. solo pasos sin magnitud) → escalar.
  if (split.total <= 0) {
    return [{ zoneCode: blockZoneCode, durationSeconds }];
  }

  // Mono-zona (una sola zona con dosis y cero `unknown`) → escalar, para que un
  // main mono-zona dé EXACTAMENTE lo mismo que antes (misma zona, misma
  // duración total, un único par). Evita ruido de redondeo.
  if (split.byZone.size <= 1 && split.unknown === 0) {
    return [{ zoneCode: blockZoneCode, durationSeconds }];
  }

  // Multi-zona: reparte la duración real en proporción al split.
  const out: ZoneDuration[] = [];
  for (const [zoneCode, dose] of split.byZone) {
    out.push({
      zoneCode,
      durationSeconds: (durationSeconds * dose) / split.total,
    });
  }
  // La dosis sin zona hereda la zona titular del bloque (o cae a null).
  if (split.unknown > 0) {
    out.push({
      zoneCode: blockZoneCode,
      durationSeconds: (durationSeconds * split.unknown) / split.total,
    });
  }
  return out;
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
    // La del PLAN manda sobre la del catálogo (fuente única en
    // `lib/workouts/assignment-duration.ts`). Sin esto los avisos de progresión
    // de volumen comparaban semanas medidas con la columna equivocada.
    duration_s: segundosDelEntrenoDirecto(a),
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

/**
 * Carga POR DISCIPLINA de una asignación — reparte un BRICK entre las
 * disciplinas de sus segmentos (docs/specs/entrenos-complejos/transiciones-bricks.md
 * §3.2). Hasta ahora un brick (bici→carrera) contaba ENTERO como la disciplina
 * de la sesión (ciclismo) y la carga de la carrera era invisible; aquí cada
 * segmento aporta su dosis a `coalesce(segment.discipline_code,
 * session.discipline.code)` (regla de la columna `discipline_id` nullable).
 *
 * - Sesión MONO-disciplina (o brick con un solo segmento con disciplina): una
 *   sola entrada con la disciplina de la sesión y la carga total — IDÉNTICO a
 *   `disciplineOf` + `loadOf` de antes (sin regresión).
 * - Workout simple: una entrada con la disciplina del bloque.
 * - Sin disciplina resoluble: `[]` (el llamante lo excluye).
 *
 * La carga usa la MISMA noción que `loadOf` (segmentos EFECTIVOS: duración y
 * volumen del segmento, con fallback al bloque de su workout).
 */
export function disciplineLoadsOf(
  a: AssignmentRow,
): Array<{ disciplineCode: string; volume_m: number; duration_s: number }> {
  if (a.session) {
    const brickSegments: BrickSegmentInput[] = assignmentEffectiveSegments(a).map(
      (seg) => {
        const block = seg.workout?.block ?? null;
        return {
          disciplineCode: seg.discipline_code ?? null,
          durationSeconds:
            seg.duration_seconds ?? block?.target_duration_seconds ?? 0,
          volumeMeters: seg.volume_meters ?? block?.target_volume_meters ?? 0,
        };
      },
    );
    const split = sessionDisciplineSplit(brickSegments, a.session.discipline.code || null);
    return split.map((d) => ({
      disciplineCode: d.disciplineCode,
      volume_m: d.volumeMeters,
      duration_s: d.durationSeconds,
    }));
  }
  const code = disciplineOf(a);
  if (!code) return [];
  const l = loadOf(a);
  return [{ disciplineCode: code, volume_m: l.volume_m, duration_s: l.duration_s }];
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

/**
 * Forma MÍNIMA que necesita `resolveMicrocycleTypes` — un mesociclo con su
 * código de fase y sus microciclos. Se declara aquí (y no se reusa
 * `PeriodizationDetail`) para que el test colocado pueda construir el caso con
 * cuatro campos en vez de una periodización entera.
 */
export interface MicrocycleTypeInput {
  id: string;
  phaseCode: string | null;
  microcycles: Array<{
    id: string;
    week_start: string | null;
    microcycle_type: string | null;
  }>;
}

/**
 * TIPO DE SEMANA (`CARGA|IMPACTO|AJUSTE|REC|RECU`) por microciclo, con la MISMA
 * política que la foto (`fetch-foto-core.ts`): el valor PERSISTIDO en
 * `microcycles.microcycle_type` SIEMPRE manda —incluidas las ediciones del
 * coach— y las semanas a `null` se DERIVAN con la misma función pura que sembró
 * las horas (`resolveWeekPlansByMicrocycle`), así que tipo y volumen no pueden
 * divergir.
 *
 * Por qué hace falta aquí: el panel de avisos decide "¿hubo/habrá descarga?" y
 * el tipado se escribe con un batch de UPDATEs sueltos que puede quedarse a
 * medias (se han visto planes con 19 de 28 semanas a `null`). Sin la
 * derivación, esas semanas volverían a leerse como semanas de carga y el falso
 * "Sin semana de descarga en 4 semanas" reaparecería justo en los planes peor
 * tipados.
 *
 * Nunca lanza: si la derivación falla se cae al valor persistido (o a `null`,
 * que las reglas tratan como "tipo desconocido" y resuelven por volumen/fase).
 * Exportada para el test colocado.
 *
 * `cicloSemanasDeCarga`: el ciclo de recuperación del atleta (cascada
 * plan→atleta, `ciclo-de-recuperacion.ts`; null = doctrina por fase). Sin él,
 * el panel derivaría con la cadencia de fase mientras el motor siembra con la
 * del atleta — y volvería el falso «Sin semana de descarga en N semanas».
 */
export function resolveMicrocycleTypes(
  mesos: MicrocycleTypeInput[],
  cicloSemanasDeCarga: number | null = null,
): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const meso of mesos) {
    for (const mc of meso.microcycles) out.set(mc.id, mc.microcycle_type ?? null);
  }

  try {
    const micros = mesos.flatMap((meso) =>
      meso.microcycles.map((mc) => ({
        id: mc.id,
        mesocycle_id: meso.id,
        week_start: mc.week_start,
      })),
    );
    if (micros.length === 0) return out;

    const plans = resolveWeekPlansByMicrocycle(
      mesos.map((meso) => ({
        id: meso.id,
        phase: planPhaseFromTrainingPhaseCode(meso.phaseCode),
      })),
      micros,
      { cicloSemanasDeCarga },
    );
    for (const [microId, plan] of plans) {
      if (out.get(microId) != null) continue; // el persistido SIEMPRE manda
      out.set(microId, plan.type);
    }
  } catch (err) {
    // Nunca bloquear el panel por la derivación: sin ella se vuelve al `null`.
    console.error("[getMicrocycleSuggestions] derivar el tipo de microciclo", err);
  }

  return out;
}

/** Aplana los microciclos del plan (en orden cronológico) con sus agregados. */
function flattenMicrocycles(
  p: PeriodizationDetail,
  cicloSemanasDeCarga: number | null = null,
): FlatMicro[] {
  const flat: FlatMicro[] = [];

  // Tipo de semana (persistido o derivado) — ver `resolveMicrocycleTypes`.
  const typeByMicro = resolveMicrocycleTypes(
    p.mesocycles.map((meso) => ({
      id: meso.id,
      phaseCode: meso.phase.code,
      microcycles: (meso.microcycles as MicrocycleRow[]).map((mc) => ({
        id: mc.id,
        week_start: mc.week_start,
        microcycle_type: mc.microcycle_type,
      })),
    })),
    cicloSemanasDeCarga,
  );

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
          // La fila TIPO viaja con la carga: es lo que permite a `ruleRecovery`
          // y a `referenceLoadForOverload` reconocer una descarga PROGRAMADA
          // aunque su volumen no caiga el 40% de Bompa & Haff (la de este
          // proyecto cae un 33%).
          microcycle_type: typeByMicro.get(mc.id) ?? null,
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
        // Un BRICK reparte su carga entre las disciplinas de sus segmentos
        // (bici→carrera → una entrada de bici y una de carrera), así el pico de
        // sesión se compara contra el histórico de la disciplina CORRECTA, no
        // todo contra ciclismo. Una sesión mono-disciplina da una sola entrada,
        // idéntica a antes (misma disciplina, misma carga, mismo id).
        const disciplineLoads = disciplineLoadsOf(a);
        if (disciplineLoads.length === 0) continue;
        const isBrick = disciplineLoads.length > 1;

        for (const dl of disciplineLoads) {
          // La carga es duración si la hay y volumen si no — dos ESCALAS
          // distintas. Se etiqueta la unidad para que `analyzeSessionSpikes` no
          // compare segundos con metros (un "+215%" sin significado).
          const load =
            dl.duration_s > 0
              ? dl.duration_s
              : dl.volume_m > 0
                ? dl.volume_m
                : null;
          const loadUnit: "duration_s" | "volume_m" | undefined =
            dl.duration_s > 0
              ? "duration_s"
              : dl.volume_m > 0
                ? "volume_m"
                : undefined;

          out.push({
            // Id estable y ÚNICO: un brick emite dos entradas con el mismo
            // assignment, así que la disciplina lo desambigua (evita colisión
            // del id de la sugerencia `…:session_spike:<assignmentId>`). Una
            // sesión mono-disciplina conserva `a.id` a secas (sin regresión).
            assignmentId: isBrick ? `${a.id}:${dl.disciplineCode}` : a.id,
            microcycleId: mc.id,
            date: a.scheduled_date,
            disciplineCode: dl.disciplineCode,
            load,
            loadUnit,
          });
        }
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
  let p: PeriodizationDetail | null;
  try {
    p = await fetchPeriodizationById(periodizationId);
  } catch (err) {
    // Panel NO crítico: `app/(app)/periodization/[id]/page.tsx` ya resolvió y
    // validó la periodización por su cuenta (fetchPeriodizationById directo,
    // ANTES del Promise.all donde vive esta llamada). Un fallo AQUÍ (segunda
    // lectura completa, redundante, solo para derivar sugerencias) no debe
    // tirar la página entera a error.tsx — se degrada a "sin sugerencias",
    // mismo criterio que ya usa este fichero más abajo con
    // `resolveWeekPlansByMicrocycle` ("Nunca bloquear el panel por la
    // derivación"). Ver bugfix/periodizacion-404-fetchperiodizationbyid-q1
    // (engram): `fetchPeriodizationById` ahora LANZA ante un error real de
    // Postgres (antes devolvía `null`, indistinguible de "no existe").
    console.error("[getMicrocycleSuggestions] fetchPeriodizationById", err);
    return [];
  }
  if (!p) return [];

  const supabase = await createClient();
  // El ciclo de recuperación del atleta (cascada plan→atleta, fail-soft): la
  // derivación de tipos del panel usa la MISMA cadencia que sembró el motor.
  const cicloDeRecuperacion = await fetchCicloDeRecuperacion(supabase, periodizationId);
  const flat = flattenMicrocycles(p, cicloDeRecuperacion?.semanasDeCarga ?? null);
  // LA CARRERA DE ESTE PLAN, y ninguna otra (selectPlanLinkedEvent — fuente
  // única, ver su docblock). El `?? find(priority === "A")` que había aquí
  // cogía la primera carrera A del ATLETA, de cualquier plan: un plan sin
  // evento objetivo salía con nueve avisos «Quedan 0 semanas para la
  // competición y solo 0% del tiempo es Z4+», anclados en un ironman vinculado
  // a OTRA periodización y fechado DOS MESES ANTES de que empezara este plan.
  // Sin vinculado, `weeksToEvent` es null y `ruleSpecificity` se calla sola
  // (principles.ts) — que es lo correcto: no hay carrera de la que estar cerca.
  const allGoalEvents = await fetchGoalEventsByAthlete(supabase, p.athlete.id);
  const linkedEvent = selectPlanLinkedEvent(allGoalEvents, periodizationId);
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
