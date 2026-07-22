/**
 * assign-catalog-workouts.ts — CAPA 3 en PRODUCCIÓN: por cada sesión de la foto
 * (microcycle_zone_distribution) resuelve un entreno REAL del catálogo o, si no
 * hay para la coordenada, GENERA uno adaptando la zona adyacente
 * (resolveOrGenerate), y crea las `workout_assignments` con su carga por sesión.
 *
 * Antes esto vivía SOLO en scripts/eval (medía D4 contra una capa que ningún
 * coach recibía). Aquí es el flujo real: fillFotoGridCore lo llama tras sembrar
 * la rejilla, de modo que un plan de producción trae entrenos enlazados.
 *
 * Carga por sesión = `target_tss` del microciclo repartido PONDERADO por
 * duración×IF² (una salida larga pesa más que un opener); progresa por semana y
 * descarga en REC. Los GENERADOS llevan nota honesta en `custom_description`
 * ("⚙ adaptado… pendiente de validación") — semilla de la cola de validación
 * del coach (docs/specs/planificacion-3-capas). Idempotente: borra las
 * asignaciones del plan antes de recrear. No-fatal por contrato del caller.
 *
 * Obj6 completo: además del texto, cada fila GENERADA escribe
 * `generated_status: 'pending'` (columna nueva, supabase/migrations/
 * 20260718090000_workout_assignments_generated_status.sql) — DEFENSIVO: si esa
 * migración no se ha aplicado todavía (42703), el INSERT reintenta sin el
 * campo (`toInsertRow`, más abajo). La generación de un plan NUNCA debe
 * romperse por esta columna nueva.
 *
 * Sin `server-only`: SupabaseLike para SSR (acción) y service-role (harness).
 */

import { deriveSessionObjective } from "./session-objective";
import { resolveOrGenerate, type CatalogBlockRow } from "./resolve-catalog-workout";
import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import { buildWeekSchedule, type ZoneCount } from "./build-week-schedule";
import type { ScheduledDay } from "./session-scheduler";
import type { LongSessionTarget } from "./seed-plan-volume-core";
import { isMissingColumnError } from "./validation-queue";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type AssignResult =
  | {
      ok: true;
      created: number;
      generated: number;
      unresolved: number;
      schedWarningWeeks: number;
      /**
       * Semana de RESISTENCIA ya colocada en dias, por microciclo — el mismo
       * `buildWeekSchedule` que se usa aqui dentro, expuesto para que
       * `assignStrengthSessions` (fase 2b) coloque la fuerza esquivando los
       * dias duros REALES en vez de recalcular el reparto por su cuenta y
       * arriesgarse a que los dos no coincidan. Aditivo: nadie mas lo lee.
       */
      weekSchedules: Array<{ microcycle_id: string; days: ScheduledDay[] }>;
    }
  | { ok: false; error: string };

/** IF representativo por zona (Coggan) para ponderar la carga por sesión. */
const ZONE_IF: Record<string, number> = {
  Z1: 0.55, Z2: 0.7, Z3: 0.8, Z4: 0.88, Z5: 0.95, Z6: 1.05, Z7: 1.15, Z8: 1.25,
};

/**
 * Reparte los DÍAS que el scheduler (`buildWeekSchedule`) asignó a cada sesión
 * de la semana, en el MISMO orden en que se crean las asignaciones. Consume por
 * (disciplina|zona); si el scheduler no colocó alguna (dura sin hueco), cae a un
 * reparto rotatorio por los días disponibles (nunca apila). Puro y determinista
 * — es la lógica donde vivía el P0 it11, ahora aislada y testeable. Devuelve un
 * día (1..7) por cada `session`, alineado 1:1 con el array de entrada.
 */
export function assignDays(
  scheduleDays: Array<{ day: number; sessions: Array<{ discipline: string; zone: string }> }>,
  sessions: Array<{ discipline: string; zone: string }>,
  availableDays: number[],
): number[] {
  const queue = new Map<string, number[]>();
  for (const d of scheduleDays) {
    for (const s of d.sessions) {
      const k = `${s.discipline}|${s.zone}`;
      const q = queue.get(k);
      if (q) q.push(d.day);
      else queue.set(k, [d.day]);
    }
  }
  const fallback = availableDays.length > 0 ? availableDays : [1];
  const out: number[] = [];
  let fbIdx = 0;
  for (const s of sessions) {
    const q = queue.get(`${s.discipline}|${s.zone}`);
    if (q && q.length > 0) out.push(q.shift()!);
    else out.push(fallback[fbIdx++ % fallback.length]!);
  }
  return out;
}

/**
 * Índice (microciclo|disciplina) → duración objetivo del LARGO (segundos), de
 * los `longSessionTargets` que sembró seedPlanVolumeCore (fuente única:
 * discipline-volume.ts `resolveLongSessionDuration`, escalado a la DISTANCIA
 * del objetivo — no al nivel del catálogo). Puro: aísla el lookup del resto de
 * assignCatalogWorkouts para poder testearlo sin Supabase.
 */
export function buildLongTargetIndex(
  targets: readonly LongSessionTarget[] | undefined,
): Map<string, number> {
  const index = new Map<string, number>();
  for (const t of targets ?? []) {
    index.set(`${t.microcycle_id}|${t.discipline}`, t.duration_s);
  }
  return index;
}

/**
 * Duración PLANEADA (segundos) a escribir en la asignación. SOLO la sesión
 * LARGA (isLong, marcada por buildWeekSchedule — una por disciplina-larga y
 * semana) recibe el target; el resto de sesiones de esa disciplina esa semana
 * no se tocan (siguen heredando `workout_blocks.target_duration_seconds`, el
 * default del catálogo). null = sin override (usa el default del catálogo):
 * o esta ocurrencia no es la larga, o no había target para (microciclo,
 * disciplina) — p.ej. sin coachId aguas arriba, fillFotoGridCore no siembra
 * horas y longSessionTargets llega vacío; el largo simplemente no escala, no
 * rompe nada. Raíz del veredicto de realismo it13 (largo plano al nivel).
 */
export function resolveLongDurationOverride(
  isLong: boolean,
  microcycleId: string,
  discipline: string,
  longTargetIndex: ReadonlyMap<string, number>,
): number | null {
  if (!isLong) return null;
  return longTargetIndex.get(`${microcycleId}|${discipline}`) ?? null;
}

/** Carga el índice del catálogo (workouts × su bloque), paginado (Supabase corta a 1000). */
async function loadCatalogIndex(
  supabase: SupabaseLike,
  zoneCodeById: Map<number, string>,
): Promise<CatalogBlockRow[]> {
  const index: CatalogBlockRow[] = [];
  for (let page = 0; page < 20; page++) {
    const { data } = await supabase
      .from("workouts")
      .select("id, workout_blocks(discipline_id, zone_id, objective_id, level_id, estimated_tss)")
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    const batch = (data ?? []) as Array<{
      id: number;
      workout_blocks: { discipline_id: number; zone_id: number; objective_id: number; level_id: number; estimated_tss: number | null } | null;
    }>;
    for (const w of batch) {
      const b = w.workout_blocks;
      if (!b) continue;
      index.push({
        workoutId: w.id,
        disciplineId: b.discipline_id,
        zoneId: b.zone_id,
        zoneCode: zoneCodeById.get(b.zone_id) ?? "",
        objectiveId: b.objective_id,
        levelId: b.level_id,
        estimatedTss: b.estimated_tss,
      });
    }
    if (batch.length < 1000) break;
  }
  return index;
}

/**
 * Enlaza cada sesión de la foto con un entreno del catálogo (o generado) y crea
 * las workout_assignments. `defaultLevelN` = nivel representativo del atleta.
 */
export async function assignCatalogWorkouts(
  supabase: SupabaseLike,
  periodizationId: string,
  /** Override del nivel representativo; si se omite se lee del atleta (o 6). */
  levelOverride?: number,
  /**
   * Objetivos de duración del LARGO por (microciclo, disciplina), del mismo
   * resultado de seedPlanVolumeCore que fillFotoGridCore ya invoca para
   * sembrar horas (F2 · Capa 3 wiring). Ausente/vacío → ninguna asignación
   * recibe override; el comportamiento es el de antes (duración = catálogo).
   */
  longSessionTargets?: LongSessionTarget[],
): Promise<AssignResult> {
  // Lookups.
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const discCodeById = new Map<number, string>();
  for (const d of (discs ?? []) as Array<{ id: number; code: string }>) discCodeById.set(d.id, d.code);
  const { data: zonesRows } = await supabase.from("zones").select("id, code");
  const zoneCodeById = new Map<number, string>();
  for (const z of (zonesRows ?? []) as Array<{ id: number; code: string }>) zoneCodeById.set(z.id, z.code);
  const { data: lvlRows } = await supabase.from("athlete_levels").select("id, n");
  const levelIdByN = new Map<number, number>();
  const nByLevelId = new Map<number, number>();
  for (const l of (lvlRows ?? []) as Array<{ id: number; n: number }>) {
    levelIdByN.set(l.n, l.id);
    nByLevelId.set(l.id, l.n);
  }
  const { data: objRows } = await supabase.from("objectives").select("id, code");
  const objectiveIdByCode = new Map<string, number>();
  for (const o of (objRows ?? []) as Array<{ id: number; code: string }>) objectiveIdByCode.set(o.code, o.id);

  // Nivel representativo + DÍAS DISPONIBLES del atleta. El nivel afina la
  // VARIACIÓN dentro de la coordenada; los días disponibles gobiernan el reparto
  // por días del scheduler. Defaults: nivel 6, los 7 días.
  let repLevelN = levelOverride ?? 6;
  let availableDays: number[] = [1, 2, 3, 4, 5, 6, 7];
  {
    const { data: perRow } = await supabase.from("periodizations").select("athlete_id").eq("id", periodizationId).single();
    const athleteId = (perRow as { athlete_id: string } | null)?.athlete_id;
    if (athleteId) {
      const { data: ath } = await supabase.from("athletes").select("available_days").eq("id", athleteId).single();
      const ad = (ath as { available_days: number[] | null } | null)?.available_days;
      if (Array.isArray(ad) && ad.length > 0) availableDays = ad.filter((d) => d >= 1 && d <= 7);
      if (levelOverride == null) {
        const { data: advl } = await supabase.from("athlete_discipline_levels").select("level_id").eq("athlete_id", athleteId);
        const ns = ((advl ?? []) as Array<{ level_id: number }>).map((r) => nByLevelId.get(r.level_id)).filter((n): n is number => n != null);
        if (ns.length > 0) repLevelN = Math.round(ns.reduce((a, b) => a + b, 0) / ns.length);
      }
    }
  }

  const index = await loadCatalogIndex(supabase, zoneCodeById);
  if (index.length === 0) return { ok: false, error: "Catálogo vacío (sin workouts)." };

  // Lookup (microciclo|disciplina) → duración objetivo del largo, para aplicar
  // a la sesión LARGA de cada disciplina más abajo (ver resolveLongDurationOverride).
  const longTargetIndex = buildLongTargetIndex(longSessionTargets);

  // Estructura del plan.
  const { data: mesoRows } = await supabase.from("mesocycles").select("id, phase_id").eq("periodization_id", periodizationId);
  const mesos = (mesoRows ?? []) as Array<{ id: string; phase_id: number }>;
  if (mesos.length === 0) return { ok: false, error: "El plan no tiene mesociclos." };
  const { data: phaseRows } = await supabase.from("training_phases").select("id, code");
  const phaseCodeById = new Map<number, string>(((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]));
  const phaseByMeso = new Map(mesos.map((m) => [m.id, phaseCodeById.get(m.phase_id) ?? "base"] as const));

  const { data: microRows } = await supabase
    .from("microcycles")
    .select("id, week_start, microcycle_type, mesocycle_id, target_tss")
    .in("mesocycle_id", mesos.map((m) => m.id));
  const micros = (microRows ?? []) as Array<{ id: string; week_start: string; microcycle_type: string | null; mesocycle_id: string; target_tss: number | null }>;
  if (micros.length === 0) return { ok: false, error: "El plan no tiene microciclos." };
  const microById = new Map(micros.map((m) => [m.id, m] as const));
  const microIds = micros.map((m) => m.id);
  const weekIndexByMicro = new Map<string, number>();
  [...micros].sort((a, b) => a.week_start.localeCompare(b.week_start)).forEach((m, i) => weekIndexByMicro.set(m.id, i));

  const { data: zdRows } = await supabase
    .from("microcycle_zone_distribution")
    .select("microcycle_id, zone_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const zd = (zdRows ?? []) as Array<{ microcycle_id: string; zone_id: number; discipline_id: number; planned_sessions_count: number }>;

  // Duración/sesiones por (microciclo, disciplina) → peso por sesión.
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_duration_s, planned_sessions_count")
    .in("microcycle_id", microIds);
  const durHByMicroDisc = new Map<string, number>();
  const sessByMicroDisc = new Map<string, number>();
  for (const r of (pvRows ?? []) as Array<{ microcycle_id: string; discipline_id: number; planned_duration_s: number | null; planned_sessions_count: number | null }>) {
    const k = `${r.microcycle_id}|${r.discipline_id}`;
    durHByMicroDisc.set(k, (durHByMicroDisc.get(k) ?? 0) + (r.planned_duration_s ?? 0) / 3600);
    sessByMicroDisc.set(k, (sessByMicroDisc.get(k) ?? 0) + (r.planned_sessions_count ?? 0));
  }
  const sessionsByMicro = new Map<string, number>();
  for (const c of zd) sessionsByMicro.set(c.microcycle_id, (sessionsByMicro.get(c.microcycle_id) ?? 0) + c.planned_sessions_count);
  const sessWeight = (zoneCode: string | null, microId: string, discId: number): number => {
    const k = `${microId}|${discId}`;
    const nS = sessByMicroDisc.get(k) ?? sessionsByMicro.get(microId) ?? 1;
    const hPerSess = nS > 0 ? (durHByMicroDisc.get(k) ?? 0) / nS : 0;
    const iff = ZONE_IF[zoneCode ?? "Z2"] ?? 0.7;
    return Math.max(0.01, hPerSess * iff * iff);
  };
  const rows: Array<{
    microcycle_id: string;
    workout_id: number;
    scheduled_date: string;
    status: string;
    planned_tss: number | null;
    planned_duration_s: number | null;
    custom_description: string | null;
    /**
     * Obj6 completo: true si esta fila viene de una zona ADAPTADA
     * (resolveOrGenerate.generated) — se traduce a `generated_status:'pending'`
     * SOLO al construir cada INSERT (ver `toInsertRow` más abajo). No es, en
     * sí, una columna real de `workout_assignments`.
     */
    isGeneratedRow: boolean;
  }> = [];
  let generated = 0;
  let unresolved = 0;
  let schedWarningWeeks = 0;
  const weekSchedules: Array<{ microcycle_id: string; days: ScheduledDay[] }> = [];
  const addDays = (iso: string, n: number): string => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d!) + n * 86400000).toISOString().slice(0, 10);
  };
  const levelId = levelIdByN.get(repLevelN) ?? null;

  // Celdas agrupadas por microciclo: el reparto por días y la ponderación de la
  // carga se hacen POR SEMANA.
  const cellsByMicro = new Map<string, typeof zd>();
  for (const c of zd) {
    if (c.planned_sessions_count <= 0) continue;
    const arr = cellsByMicro.get(c.microcycle_id);
    if (arr) arr.push(c);
    else cellsByMicro.set(c.microcycle_id, [c]);
  }

  for (const [microId, cells] of cellsByMicro) {
    const micro = microById.get(microId);
    if (!micro) continue;
    const phase = planPhaseFromTrainingPhaseCode(phaseByMeso.get(micro.mesocycle_id));

    // DÍA de cada sesión con el scheduler REAL (≤1 dura/día, ≥48h entre duras,
    // largas al finde, respeta available_days) — NO `i % 7` (P0 it11: apilaba toda
    // la semana en lunes e ignoraba la disponibilidad).
    const zoneCounts: ZoneCount[] = [];
    for (const c of cells) {
      const disc = discCodeById.get(c.discipline_id);
      const zone = zoneCodeById.get(c.zone_id);
      if (disc && zone) zoneCounts.push({ discipline: disc, zone, count: c.planned_sessions_count });
    }
    const built = buildWeekSchedule({ zoneCounts, phase, microcycleType: micro.microcycle_type, levelN: repLevelN, availableDays });
    // La semana ya colocada se expone tal cual (ver AssignResult.weekSchedules):
    // es la fuente de "que dias son duros" para la fuerza (fase 2b).
    weekSchedules.push({ microcycle_id: microId, days: built.days });
    // Avisos del scheduler (dura sin hueco, largas que no caben…) que ANTES se
    // descartaban en silencio (P2 it12): cuéntalos para avisar al coach.
    if (built.warnings.length > 0) schedWarningWeeks += 1;

    // Orden canónico de sesiones (el mismo en que se crean) → coordenada + semilla.
    const weekIndex = weekIndexByMicro.get(microId) ?? 0;
    const order: Array<{ c: (typeof cells)[number]; zoneCode: string; discCode: string; objectiveId: number | null; seed: number; isLong: boolean }> = [];
    // Contador plano alineado con built.sessions: buildWeekSchedule expande
    // `zoneCounts` (que viene de este MISMO `cells`, mismo orden, mismo conteo
    // por celda — ver zoneCounts arriba) en sesiones 1:1, así que el índice
    // k-ésimo de esta expansión es EXACTAMENTE el k-ésimo de built.sessions.
    // Ahí (y solo ahí) vive el marcador `isLong` (una sesión larga por
    // disciplina-larga y semana) — se reusa aquí en vez de reimplementar la
    // regla de "cuál es la larga".
    let sessionIdx = 0;
    for (const c of cells) {
      const zoneCode = zoneCodeById.get(c.zone_id) ?? null;
      const discCode = discCodeById.get(c.discipline_id) ?? null;
      if (!zoneCode || !discCode) continue;
      const obj = deriveSessionObjective({ discipline: discCode, zone: zoneCode, phase, microcycleType: micro.microcycle_type, levelN: repLevelN });
      const objectiveId = objectiveIdByCode.get(obj.objectiveCode) ?? null;
      for (let i = 0; i < c.planned_sessions_count; i++) {
        // Salvaguarda: solo confía en el flag si la ocurrencia de built.sessions
        // coincide en (disciplina, zona) — si el alineamiento posicional se
        // rompiera alguna vez (refactor futuro), esto falla a "no es la larga"
        // en vez de aplicar el override a la sesión equivocada.
        const bs = built.sessions[sessionIdx];
        const isLong = bs?.isLong === true && bs.discipline === discCode && bs.zone === zoneCode;
        order.push({ c, zoneCode, discCode, objectiveId, seed: weekIndex + i * 37, isLong });
        sessionIdx++;
      }
    }
    // Resolver cada sesión → zona ENTREGADA (generado o no) para ponderar la carga
    // por lo REAL, no lo prescrito. Se resuelve ANTES de repartir días para que una
    // sesión SIN resolver no "gaste" el día de otra de la misma clave (consumo lazy,
    // no eager — P2 it13; dormido hoy porque unresolved=0, pero correcto).
    const placed: Array<{ zoneCode: string; discCode: string; deliveredZone: string; discId: number; workoutId: number; estimatedTss: number | null; generated: boolean; day: number; isLong: boolean }> = [];
    for (const o of order) {
      const res = resolveOrGenerate(index, o.c.discipline_id, o.c.zone_id, o.zoneCode, levelId, o.objectiveId, o.seed);
      if (!res) { unresolved += 1; continue; }
      if (res.generated) generated += 1;
      placed.push({
        zoneCode: o.zoneCode,
        discCode: o.discCode,
        deliveredZone: res.block.zoneCode || o.zoneCode,
        discId: o.c.discipline_id,
        workoutId: res.block.workoutId,
        estimatedTss: res.block.estimatedTss,
        generated: res.generated,
        day: 0,
        isLong: o.isLong,
      });
    }
    // Días del scheduler repartidos SOLO sobre las sesiones RESUELTAS (assignDays: puro/testeable).
    const days = assignDays(built.days, placed.map((p) => ({ discipline: p.discCode, zone: p.zoneCode })), availableDays);
    placed.forEach((p, k) => { p.day = days[k]!; });

    // (3) Carga por sesión ponderada por la zona ENTREGADA (un Z3 servido para un
    //     Z4 pesa como Z3, no como Z4 — el número no miente) sobre el target_tss.
    const totalW = placed.reduce((sum, p) => sum + sessWeight(p.deliveredZone, microId, p.discId), 0);
    for (const p of placed) {
      const perSessionTss = micro.target_tss != null && totalW > 0
        ? Math.round((micro.target_tss * sessWeight(p.deliveredZone, microId, p.discId)) / totalW)
        : p.estimatedTss;
      // Override de duración SOLO para la sesión LARGA de su disciplina esta
      // semana (resolveLongDurationOverride) — el resto hereda la duración del
      // catálogo (planned_duration_s null → target_duration_seconds manda,
      // sin cambios). Así el rodaje/salida larga escala con la DISTANCIA del
      // objetivo (raíz del veredicto de realismo it13) sin tocar el contenido
      // compartido del catálogo (workout_blocks es multi-atleta).
      const plannedDurationS = resolveLongDurationOverride(p.isLong, microId, p.discCode, longTargetIndex);
      rows.push({
        microcycle_id: microId,
        workout_id: p.workoutId,
        scheduled_date: addDays(micro.week_start, p.day - 1),
        status: "planned",
        planned_tss: perSessionTss,
        planned_duration_s: plannedDurationS,
        custom_description: p.generated
          ? `⚙ GENERADO: adaptado de ${p.deliveredZone} para ${p.zoneCode} — carga estimada según ${p.deliveredZone}, pendiente de validación del coach`
          : null,
        isGeneratedRow: p.generated,
      });
    }
  }

  // Idempotente: borra las asignaciones PLANIFICADAS del plan y recrea. (No toca
  // las completadas: si el atleta ya hizo entrenos, no se pisan.)
  const { error: delErr } = await supabase
    .from("workout_assignments")
    .delete()
    .in("microcycle_id", microIds)
    .eq("status", "planned");
  if (delErr) return { ok: false, error: delErr.message };

  /**
   * Fila lista para el INSERT real. `includeGeneratedStatus=false` omite el
   * campo por completo — usado tras detectar 42703 (columna aún no
   * desplegada), para que el insert quede indistinguible del comportamiento
   * previo a este incremento (Obj6 completo).
   */
  function toInsertRow(row: (typeof rows)[number], includeGeneratedStatus: boolean) {
    const { isGeneratedRow, ...base } = row;
    return includeGeneratedStatus
      ? { ...base, generated_status: isGeneratedRow ? "pending" : null }
      : base;
  }

  let created = 0;
  // Obj6 completo: aprendido tras el PRIMER 42703 (columna
  // workout_assignments.generated_status sin desplegar todavía) — evita
  // reintentar (y volver a fallar) en cada chunk siguiente de un plan grande.
  let generatedStatusColumnMissing = false;
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    const { error } = await supabase
      .from("workout_assignments")
      .insert(batch.map((r) => toInsertRow(r, !generatedStatusColumnMissing)));

    if (error && !generatedStatusColumnMissing && isMissingColumnError(error)) {
      console.warn(
        "[assignCatalogWorkouts] columna workout_assignments.generated_status no existe todavía (migración sin aplicar) — reintentando el insert sin ese campo",
      );
      generatedStatusColumnMissing = true;
      const { error: retryError } = await supabase
        .from("workout_assignments")
        .insert(batch.map((r) => toInsertRow(r, false)));
      if (retryError) return { ok: false, error: retryError.message };
      created += Math.min(500, rows.length - i);
      continue;
    }

    if (error) return { ok: false, error: error.message };
    created += Math.min(500, rows.length - i);
  }
  return { ok: true, created, generated, unresolved, schedWarningWeeks, weekSchedules };
}
