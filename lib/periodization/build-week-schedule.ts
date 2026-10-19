/**
 * build-week-schedule.ts — El INTEGRADOR: une la foto (distribución de zonas por
 * disciplina) con el objetivo exacto de cada sesión y con el scheduler por días.
 *
 * Flujo: distribución de zonas (microcycle_zone_distribution)
 *   → expande a sesiones individuales
 *   → marca la LARGA (una por disciplina-larga; PREFIERE Z1 — ver doctrina-z1.ts)
 *   → deriva el OBJETIVO exacto de cada una (coordenada del catálogo)
 *   → las coloca en los DÍAS (scheduler: recuperación, no dos duras/día, larga finde)
 *
 * Resultado: una semana con cada sesión en su día y con su coordenada
 * `(disciplina, zona, objetivo, nivel)` — lista para traer el entreno real de la
 * biblioteca (o ≈ si la celda está vacía).
 *
 * CON MINI SEMANA (F6, `miniSemana`): las sesiones de los deportes de los que
 * la mini semana habla se CASAN con sus sesiones tipo (`casarConLaMiniSemana`,
 * motor-de-la-mini-semana.ts): la larga es la que él marcó (en cualquier
 * disciplina y en su zona — sin H1 ni H3), el objetivo toma su tipo y su
 * carácter, y cada una va a SU día con un pin exacto (sin los pines de la
 * semana tipo de la temporada). Los deportes de los que no habla siguen con lo
 * de siempre. Sin mini semana, todo exactamente como antes (decisión 17).
 *
 * Puro (sin DB, sin IA): el llamador hace el fetch de la distribución y persiste/
 * muestra el resultado.
 */

import { ORDEN_ZONA_SESION_LARGA } from "./doctrina-z1";
import type { SesionTipo } from "./mini-semana";
import { casarConLaMiniSemana, deportesDeLaMiniSemana } from "./motor-de-la-mini-semana";
import { deriveSessionObjective } from "./session-objective";
import {
  scheduleWeek,
  type PrescribedSession,
  type ScheduleConstraints,
  type ScheduleResult,
} from "./session-scheduler";

export interface ZoneCount {
  discipline: string; // natacion | ciclismo | carrera
  zone: string; // "Z1".."Z8"
  count: number;
}

export interface BuildWeekInput {
  /** Distribución de la semana (sesiones por disciplina × zona), de la foto. */
  zoneCounts: ZoneCount[];
  phase?: string | null; // PlanPhase
  microcycleType?: string | null;
  levelN: number;
  availableDays?: number[];
  /**
   * Disciplinas que llevan UNA sesión LARGA la semana (salida/rodaje largo).
   * Por defecto bici + carrera (el nado rara vez tiene "larga" de finde).
   */
  longDisciplines?: string[];
  /**
   * Patrón semanal del coach (F1 autoría-directa-entrenador): pasa tal cual a
   * `scheduleWeek` — ver `ScheduleConstraints.pinnedDays` para el contrato
   * completo (reclama su día antes que cualquier heurística; si no se puede
   * honrar, cae a la heurística y lo reporta en `warnings`).
   */
  pinnedDays?: ScheduleConstraints["pinnedDays"];
  /**
   * F1 · LESIÓN/MATERIAL (`EngineConstraints.poolDays` en injuries.ts): días
   * (1=lunes…7=domingo) con acceso a piscina. `null`/ausente = sin
   * restricción (el comportamiento de siempre). Se traduce a
   * `PrescribedSession.allowedDays` SOLO en las sesiones de NATACIÓN — el
   * resto de disciplinas no lo ven, así que un atleta sin piscina fuera de
   * ciertos días no pierde días de bici o carrera por ello.
   */
  poolDays?: number[] | null;
  /**
   * J1 · VÍSPERA DEL EVENTO OBJETIVO BLINDADA: pasa tal cual a
   * `scheduleWeek` — ver `ScheduleConstraints.shieldedDays` para el contrato
   * (solo cabe una activación corta Z1/Z2; nada duro ni largo). El DÍA del
   * evento no viaja por aquí: el caller lo quita de `availableDays` antes.
   */
  shieldedDays?: readonly number[];
  /**
   * Días de TRANSICIÓN SUAVE (nada por encima de Z2): pasa tal cual a
   * `scheduleWeek` — ver `ScheduleConstraints.softDays`.
   */
  softDays?: readonly number[];
  /**
   * F6 · LA MINI SEMANA PROPIA del bloque de esta semana (`null`/ausente = el
   * bloque usa la semana tipo de la temporada y todo va como siempre). Con
   * ella, sus sesiones van con pin EXACTO y los `pinnedDays` de la temporada
   * solo quedan para los deportes de los que la mini semana no dice nada.
   */
  miniSemana?: readonly SesionTipo[] | null;
}

export interface BuiltWeek extends ScheduleResult {
  /** Todas las sesiones con su objetivo derivado (antes de repartir en días). */
  sessions: PrescribedSession[];
}

/**
 * Construye la semana programada con objetivos a partir de la distribución de
 * zonas de un microciclo.
 */
export function buildWeekSchedule(input: BuildWeekInput): BuiltWeek {
  // Los deportes de los que la mini semana habla: su larga la dice ella.
  const deportesMini = deportesDeLaMiniSemana(input.miniSemana);
  const longSet = new Set((input.longDisciplines ?? ["ciclismo", "carrera"]).filter((d) => !deportesMini.has(d)));

  // 1. Expandir la distribución en sesiones individuales. Las de NATACIÓN
  //    llevan `allowedDays` cuando la ficha del atleta acota los días de
  //    piscina (F1 · lesión/material) — el resto de disciplinas no lo ven.
  const swimAllowedDays =
    input.poolDays && input.poolDays.length > 0 ? input.poolDays : null;
  const sessions: PrescribedSession[] = [];
  for (const zc of input.zoneCounts) {
    const n = Math.max(0, Math.round(zc.count));
    for (let i = 0; i < n; i++) {
      sessions.push({
        discipline: zc.discipline,
        zone: zc.zone,
        ...(zc.discipline === "natacion" && swimAllowedDays ? { allowedDays: swimAllowedDays } : {}),
      });
    }
  }

  // 2. Marcar UNA sesión larga por disciplina-larga.
  //
  //    LA LARGA ES Z1 — decisión del entrenador (2026-08-29), y la medición la
  //    respalda. Antes esto era `aerobic.find(Z2) ?? aerobic[0]`: prefería Z2 y
  //    solo caía a Z1 si la semana no traía ninguna Z2. En su corpus, mirando
  //    la sesión MÁS LARGA de cada semana con 2+ sesiones, la Z2 pura no gana
  //    NI UNA VEZ en 129 semanas (bici 64 · carrera 65); la Z1 es la primera
  //    entre las que llevan zona escrita (bici 15 de 35 = 43 %, carrera 9 de
  //    40 = 23 %). El motor prefería justo la zona que nunca gana.
  //
  //    El orden es un parámetro de doctrina (`ORDEN_ZONA_SESION_LARGA`), no un
  //    literal: si él lo recalibra, se cambia allí y no aquí.
  //
  //    F6: con mini semana, ANTES se casan sus sesiones (y sus largas, las que
  //    él marcó); esta regla solo queda para los deportes de los que no habla.
  const exactPins = deportesMini.size > 0 ? casarConLaMiniSemana(sessions, input.miniSemana!) : [];
  for (const disc of longSet) {
    const aerobic = sessions.filter(
      (s) => s.discipline === disc && (s.zone === "Z1" || s.zone === "Z2") && !s.isLong,
    );
    const pick =
      ORDEN_ZONA_SESION_LARGA.map((z) => aerobic.find((s) => s.zone === z)).find(Boolean) ??
      aerobic[0];
    if (pick) pick.isLong = true;
  }

  // 3. Derivar el objetivo exacto (coordenada) de cada sesión.
  for (const s of sessions) {
    const obj = deriveSessionObjective({
      discipline: s.discipline,
      zone: s.zone,
      phase: input.phase,
      microcycleType: input.microcycleType,
      levelN: input.levelN,
      isLong: s.isLong,
      // F6: el tipo y el carácter de su sesión tipo (ausentes sin mini semana).
      tipo: s.tipo,
      caracter: s.caracter,
    });
    s.objectiveCode = obj.objectiveCode;
    s.levelN = obj.levelN;
    s.label = obj.label;
    // La FUNCIÓN viaja aparte de la coordenada: la coordenada puede degradar en
    // el catálogo, la función no debe perderse con ella.
    s.baseFunction = obj.baseFunction;
  }

  // 4. Repartir en los días de la semana.
  //    F6: con mini semana, sus pines exactos SUSTITUYEN a los de la semana
  //    tipo de la temporada en los deportes de los que ella habla (§4.5); un
  //    deporte del que no dice nada conserva los suyos, como hoy.
  const sched = scheduleWeek(sessions, {
    availableDays: input.availableDays,
    pinnedDays:
      deportesMini.size > 0
        ? [...exactPins, ...(input.pinnedDays ?? []).filter((p) => !deportesMini.has(p.discipline))]
        : input.pinnedDays,
    shieldedDays: input.shieldedDays,
    softDays: input.softDays,
  });
  return { ...sched, sessions };
}
