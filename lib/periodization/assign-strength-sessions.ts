/**
 * assign-strength-sessions.ts — La FUERZA llega al CALENDARIO (fase 2b).
 *
 * El hueco que cierra este modulo (verificado en codigo antes de escribirlo):
 * `gimnasio` (id 4) YA existe como disciplina, la fila «GYM Nº ses» de la Foto
 * YA se pinta (periodization-foto.tsx) y `seed-plan-volume-core.ts` YA siembra
 * sesiones de gym en `microcycle_plan_volume` cuando `athletes.includes_gym`.
 * PERO la fuerza no llegaba nunca al calendario: `assignCatalogWorkouts`
 * construye sus sesiones SOLO desde `microcycle_zone_distribution`, y el
 * gimnasio no tiene filas ahi porque no tiene zonas. La fuerza se veia en la
 * foto y desaparecia en el plan del atleta.
 *
 * Camino limpio (fase2-disciplinas-y-fuerza.md §4.4), SIN tocar el catalogo ni
 * la rejilla de zonas:
 *   1. lee las sesiones de gym ya sembradas en `microcycle_plan_volume`;
 *   2. les da DIA con `placeStrengthSessions` (evita los dias duros; NO pasa
 *      por `buildWeekSchedule`, cuya entrada es `ZoneCount`);
 *   3. crea `workout_assignments` con `workout_id: null` y la DOSIS en
 *      `custom_description` — `3 x 8 (20) ~65% 1RM. R:1m30`, el formato literal
 *      del entrenador, que escribe la dosis en el titulo (analisis-y-
 *      adaptacion.md §5.1). Sin necesidad de zonas de gimnasio, `objective_id`
 *      ni `level_id`: una sesion de fuerza no tiene coordenada de catalogo.
 *
 * La dosis progresa por la escalera INVERSA de P12 (`strengthDoseForStep`):
 * peldano = semana dentro del mesociclo (`strengthStepForWeek`), CON UNA
 * EXCEPCION (decision del entrenador, 19-oct-2026): en la semana de DESCARGA de
 * un mesociclo (3+1) la fuerza vuelve al PRIMER peldano (3x8 ~65%), salvo en
 * mantenimiento (taper/carrera: «no se baja la carga, se baja el volumen»).
 * Que semana es de descarga lo decide `resolveDeloadByMicrocycle`, la MISMA
 * respuesta que usa la escalera de resistencia. La ROTACION de variantes sigue
 * la semana REAL (`rotationWeek`) para que la descarga no repita la semana 1.
 * El titulo lo da `buildStrengthSessionPlan` (dosis + notacion del descanso de
 * SU formato).
 *
 * MINI SEMANA DEL BLOQUE (F5, propuesta §5.4, decisiones 13 e I4): en las
 * semanas de un bloque cuya mini semana PROPIA tiene sesiones `gym`, los DIAS de
 * gimnasio son esos (mandan sus dias, aunque superen lo que la doctrina pondria
 * por horas y fase) y `placeStrengthSessions` NO se llama. Solo manda el DIA y
 * el NUMERO: el peldano, la dosis, la rotacion y el titulo siguen siendo los de
 * arriba (I4), descarga incluida. Siguen por encima de la mini semana (I3/J1):
 * los dias que el atleta no puede entrenar y los de carrera reservados; un dia
 * de gym de la mini semana que cae ahi no se coloca y se cuenta en
 * `gymDeLaMiniSemanaVetados`. Bloques sin mini semana propia (o si no se puede
 * leer: fail-soft): la colocacion de siempre.
 *
 * Tampoco se suma encima del entrenador: una semana con algun entreno suyo
 * (semanas-del-entrenador.ts) no recibe fuerza del motor.
 *
 * Idempotente SIN borrar nada ajeno: un `workout_id` nulo tambien lo tienen las
 * asignaciones de sesion de biblioteca (`session_id`) y el texto libre que el
 * coach escribe a mano (`assignWorkout`, actions.ts:479). Por eso aqui NO se
 * hace el delete-y-recrea de `assignCatalogWorkouts`, sino que se SALTAN los
 * (semana, dia) que ya tienen fuerza — reconocida por `isStrengthDoseTitle`.
 *
 * No-fatal por contrato del caller (fillFotoGridCore), igual que su hermana.
 * Sin `server-only`: SupabaseLike para SSR (accion) y service-role (harness).
 */

import {
  isStrengthDoseTitle,
  placeStrengthSessions,
  type StrengthPlacementDay,
} from "./strength-volume";
import { motorPhaseFromTrainingPhaseCode, type MotorPhase } from "./phase-map";
import { resolveDeloadByMicrocycle } from "./deload-by-microcycle";
import { strengthStepForWeek } from "./strength-volume";
import { cargarReservasDeCarrera } from "./reserva-dia-de-carrera";
import { shiftIso, todayIso } from "./utils";
import { isDateLived, isWeekLived } from "./plan-temporal-state";
import { cargarSemanasDelEntrenador } from "./semanas-del-entrenador";
import { diasOcupados } from "./completar-semana";
import { esZonaCompartibleConFuerza } from "./doctrina-gimnasio";
import {
  countPlacementBreaches,
  type PlacedSession,
  type PlacementBreaches,
} from "./session-scheduler";
import {
  buildStrengthSession,
  buildStrengthSessionPlan,
  strengthPhaseForMotorPhase,
} from "../strength/session-plan";
import type { StrengthEquipment, StrengthPhase } from "../strength/catalog";
import { availableGymEquipment, parseEquipmentProfile, type EngineConstraints } from "../athletes/injuries";
import { materialQueRige } from "../grupos/material-del-grupo";
import { leerMaterialDelGrupoDelAtleta } from "../grupos/material-del-grupo-queries";
import { diasDelAtleta } from "./horas-del-bloque";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { leerMiniSemanaDelMesociclo } from "./mini-semana-queries";
import type { SesionTipo } from "./mini-semana";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Semana de endurance ya colocada en dias, tal y como la devuelve
 * `assignCatalogWorkouts` (que ya la calcula con `buildWeekSchedule`; volver a
 * calcularla aqui seria duplicar el reparto y arriesgarse a que los dos no
 * coincidan). Ausente → la fuerza se coloca sin informacion de dias duros:
 * reparte por los dias disponibles, que es lo mejor que se puede hacer.
 */
export interface WeekSchedule {
  microcycle_id: string;
  days: StrengthPlacementDay[];
}

export type StrengthAssignResult =
  | {
      ok: true;
      /** Asignaciones de fuerza creadas. */
      created: number;
      /** Sesiones de fuerza omitidas porque ese (semana, dia) ya tenia una. */
      skipped: number;
      /** Semanas con al menos una sesion de fuerza prevista. */
      weeks: number;
      /**
       * Lineas de ejercicio escritas en `strength_session_items` (fase 2 del
       * catalogo). 0 si la tabla todavia no esta desplegada — la fuerza sigue
       * llegando al calendario con su `custom_description`, solo que sin
       * detalle. Ver `insertStrengthItems`.
       */
      items: number;
      /**
       * GUARDA DEL PASADO (J8, mismo criterio que assign-catalog-workouts.ts
       * § GUARDA DEL PASADO): semanas con fuerza prevista que quedaron fuera
       * por VIVIDAS. Historia, no plan: ni se colocan ni cuentan en `weeks`.
       */
      semanasVividasExcluidas: number;
      /**
       * SEMANAS DEL ENTRENADOR (semanas-del-entrenador.ts): semanas con fuerza
       * prevista que quedaron fuera porque ya tienen algún entreno suyo. La
       * fuerza no se suma encima de lo que él puso, igual que la resistencia.
       */
      semanasDelEntrenadorExcluidas: number;
      /**
       * GUARDA DEL PASADO: fechas DISTINTAS ya vividas de la semana EN CURSO
       * en las que la fuerza NO se colocó (ayer historia, hoy plan).
       */
      diasVividosExcluidos: number;
      /**
       * REGLAS DE SEPARACION rotas al meter la fuerza en la semana, agregadas
       * del plan entero (ver `countPlacementBreaches`, session-scheduler.ts).
       *
       * La fuerza es el caso con EVIDENCIA de verdad (Robineau 2016: <6 h
       * entre fuerza y resistencia degrada la adaptacion), y sin embargo su
       * colocador solo PREFERIA esquivar el dia duro: cuando el tope de
       * sesiones/dia dejaba libre unicamente dias con dura, aterrizaba ahi —
       * y cuando todos los dias estaban al tope, apilaba una 3ª sesion. Las
       * dos cosas, en silencio. Aqui se cuentan para que el coach las vea.
       */
      placementBreaches: PlacementBreaches;
      /**
       * MINI SEMANA (F5): semanas cuyo gym lo pusieron los dias de la mini
       * semana del bloque (no `placeStrengthSessions`).
       */
      semanasConGymDeLaMiniSemana?: number;
      /**
       * MINI SEMANA (F5, decision 13): semanas en que sus sesiones de gym
       * superan las que pondria la doctrina por horas y fase (el aviso: se
       * respeta lo suyo).
       */
      semanasConGymSobreElTope?: number;
      /**
       * MINI SEMANA (F5): dias de gym de la mini semana que NO se colocaron por
       * caer en un dia vetado (el atleta no entrena / carrera reservada).
       */
      gymDeLaMiniSemanaVetados?: number;
    }
  | { ok: false; error: string };

/**
 * Los dias de gimnasio de una mini semana, ordenados (repetidos si pone dos
 * el mismo dia). Vacio = no hay gym en ella → rige la colocacion de siempre.
 * Pura.
 */
export function diasDeGymDeLaMiniSemana(sesiones: readonly Pick<SesionTipo, "disciplina" | "tipo" | "dia">[]): number[] {
  return sesiones
    .filter((s) => s.disciplina === "gimnasio" || s.tipo === "gym")
    .map((s) => s.dia)
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
    .sort((a, b) => a - b);
}

/**
 * Los dias de gym que quedan de los de la mini semana tras quitar los vetados
 * (atleta que no entrena, carrera reservada). Pura.
 */
export function colocarGymDeLaMiniSemana(
  diasDeLaMiniSemana: readonly number[],
  diasPosibles: readonly number[],
): { dias: number[]; vetados: number } {
  const ok = new Set(diasPosibles);
  const dias = diasDeLaMiniSemana.filter((d) => ok.has(d));
  return { dias, vetados: diasDeLaMiniSemana.length - dias.length };
}


/**
 * Crea las `workout_assignments` de FUERZA de una periodizacion a partir de las
 * sesiones de gym ya sembradas en `microcycle_plan_volume`.
 *
 * `weekSchedules` viene de `assignCatalogWorkouts` (misma llamada de
 * `fillFotoGridCore`) para poder esquivar los dias duros de verdad.
 *
 * `constraints` (F1 · lesión, ver injuries.ts): cuando
 * `constraints.noStrength` es true (`sin_fuerza`, lesión ACTIVA), esta
 * función no crea NINGUNA sesión de fuerza nueva — `restriccion_lesion` ya
 * avisa al coach por el canal `plan_warnings` (computeRestrictionWarnings).
 * NO borra fuerza YA asignada de antes de la lesión (esta función nunca ha
 * borrado nada ajeno — ver el docblock de arriba, "Idempotente SIN borrar
 * nada ajeno"): si la lesión llega a mitad de plan, el coach tiene que
 * limpiar a mano las sesiones ya puestas. Ausente/undefined = comportamiento
 * de siempre (sin restricción).
 *
 * GUARDA DEL PASADO (J8, sin opt-out — assign-catalog-workouts.ts § GUARDA
 * DEL PASADO): esta función recorre SIEMPRE el plan entero, así que sin la
 * guarda cada pasada resembraba fuerza en semanas ya vividas (la cola «Por
 * validar» con fechas de febrero). Ni semana vivida ni día vivido de la
 * semana en curso reciben fuerza; `today` se inyecta SOLO para tests y en
 * producción vale `todayIso()`.
 *
 * ALCANCE (`alcance`): las semanas en las que esta pasada puede escribir
 * fuerza — los callers pasan el MISMO alcance que acaba de escribir la
 * resistencia (`AssignResult.alcanceEscrito`). Ausente = el plan entero (lo
 * de siempre). Sin él, con el horizonte encendido la fuerza se escribía en las
 * semanas que el horizonte dejaba como intención, y esas entraban después por
 * su suelo: el plan se materializaba entero por la puerta de atrás.
 */
export async function assignStrengthSessions(
  supabase: SupabaseLike,
  periodizationId: string,
  weekSchedules?: readonly WeekSchedule[],
  constraints?: Pick<EngineConstraints, "noStrength">,
  today: string = todayIso(),
  alcance?: readonly string[],
  /**
   * «COMPLETAR ESTA SEMANA» (completar-semana.ts): esta semana entra aunque
   * sea del entrenador, la fuerza no se coloca en días que ya tienen algo y
   * solo se pone la que falta (la que ya hay descuenta).
   */
  completarSemanaId?: string,
): Promise<StrengthAssignResult> {
  const enAlcance = alcance ? new Set(alcance) : null;
  const noBreaches = (): PlacementBreaches => ({
    twoHardSameDay: 0,
    overCapacity: 0,
    strengthWithHard: 0,
    sameSystemTooClose: 0,
    outsideAllowedDays: 0,
    details: [],
  });
  const empty = {
    ok: true as const,
    created: 0,
    skipped: 0,
    weeks: 0,
    items: 0,
    semanasVividasExcluidas: 0,
    semanasDelEntrenadorExcluidas: 0,
    diasVividosExcluidos: 0,
    placementBreaches: noBreaches(),
  };
  /** Auditoria del reparto CON la fuerza dentro, agregada del plan entero. */
  const placementBreaches = noBreaches();

  // 0. F1 · LESIÓN: `sin_fuerza` (lesión ACTIVA) — no se crea fuerza nueva.
  if (constraints?.noStrength) return empty;

  // 1. La disciplina gimnasio. Si el despliegue no la tiene, no hay fuerza que
  //    colocar (no es un error: es un plan sin gimnasio).
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const gymId = ((discs ?? []) as Array<{ id: number; code: string }>).find(
    (d) => d.code === "gimnasio",
  )?.id;
  if (gymId == null) return empty;

  // 2. Estructura del plan. `phase_id` y `order_index` entran aqui para poder
  //    derivar la FASE DE FUERZA de cada mesociclo (v2 del catalogo): la
  //    doctrina distingue "base temprana" (adaptacion anatomica) de "base
  //    tardia" (fuerza maxima), y eso es el indice del mesociclo dentro de su
  //    fase, no la fase sola.
  const { data: mesoRows } = await supabase
    .from("mesocycles")
    .select("id, phase_id, order_index")
    .eq("periodization_id", periodizationId);
  const mesos = (mesoRows ?? []) as Array<{
    id: string;
    phase_id: number | null;
    order_index: number | null;
  }>;
  const mesoIds = mesos.map((m) => m.id);
  if (mesoIds.length === 0) return { ok: false, error: "El plan no tiene mesociclos." };

  const { strengthPhaseByMeso, motorPhaseByMeso, phaseCodeByMeso } = await resolveStrengthPhases(supabase, mesos);

  const { data: microRows } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id, microcycle_type")
    .in("mesocycle_id", mesoIds);
  const micros = (microRows ?? []) as Array<{
    id: string;
    week_start: string;
    mesocycle_id: string;
    microcycle_type: string | null;
  }>;
  if (micros.length === 0) return { ok: false, error: "El plan no tiene microciclos." };
  const microIds = micros.map((m) => m.id);

  // 3. Sesiones de gym ya sembradas. Si no hay ninguna, el atleta no hace
  //    fuerza (includes_gym=false) y aqui no hay nada que hacer.
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const gymSessionsByMicro = new Map<string, number>();
  for (const r of (pvRows ?? []) as Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_sessions_count: number | null;
  }>) {
    if (r.discipline_id !== gymId) continue;
    const n = r.planned_sessions_count ?? 0;
    if (n > 0) gymSessionsByMicro.set(r.microcycle_id, n);
  }

  // 3b. MINI SEMANA (F5): dias de gym que ponen las mini semanas PROPIAS de los
  //     bloques. Fail-soft: si no se puede leer, rige la colocacion de siempre.
  const gymMiniPorMeso = new Map<string, number[]>();
  const gymSembradoPorMicro = new Map(gymSessionsByMicro);
  for (const m of mesos) {
    const r = await leerMiniSemanaDelMesociclo(supabase, m.id).catch(() => null);
    if (!r || !r.ok || !r.miniSemana) continue;
    const dias = diasDeGymDeLaMiniSemana(r.miniSemana.sesiones);
    if (dias.length > 0) gymMiniPorMeso.set(m.id, dias);
  }
  // Una semana de gym de la mini semana cuenta aunque la foto no sembrara gym.
  for (const micro of micros) {
    const dias = gymMiniPorMeso.get(micro.mesocycle_id);
    if (dias) gymSessionsByMicro.set(micro.id, dias.length);
  }
  if (gymSessionsByMicro.size === 0) return empty;

  // 4. Dias entrenables del atleta (mismo criterio que assignCatalogWorkouts) y
  //    MATERIAL de gimnasio (v3): con el mismo round-trip que ya se hace por
  //    `available_days` se lee `equipment_profile` y se deriva la lista de
  //    `StrengthEquipment` disponible. `undefined` = sin material declarado =
  //    gimnasio completo (decision C, no romper las 149 existentes).
  let availableDays: number[] = [1, 2, 3, 4, 5, 6, 7];
  let availableEquipment: StrengthEquipment[] | undefined;
  // Hoisted fuera del bloque: la RESERVA del día de carrera (J1) necesita el
  // atleta para leer sus eventos, más abajo.
  let athleteId: string | null = null;
  {
    const { data: perRow } = await supabase
      .from("periodizations")
      .select("athlete_id")
      .eq("id", periodizationId)
      .single();
    athleteId = (perRow as { athlete_id: string } | null)?.athlete_id ?? null;
    if (athleteId) {
      const { data: ath } = await supabase
        .from("athletes")
        .select("available_days, equipment_profile")
        .eq("id", athleteId)
        .single();
      const row = ath as
        | { available_days: number[] | null; equipment_profile: unknown }
        | null;
      // Días que MANDAN: grupo (salvo excepción) o ficha — `diasDelAtleta`.
      const ad = diasDelAtleta(row?.available_days, await fetchPertenencia(supabase, athleteId)).dias;
      if (ad) {
        const filtered = ad.filter((d) => d >= 1 && d <= 7);
        if (filtered.length > 0) availableDays = filtered;
      }
      // `equipment_profile` es JSONB opaco; parseEquipmentProfile normaliza y
      // descarta basura. Si la columna no existe todavia (pre-deploy), `row`
      // no la trae y `availableGymEquipment({})` devuelve undefined — igual que
      // «sin material declarado». No hay try/catch: un fallo de select cae por
      // el `data: null` habitual, no revienta.
      // Lo que el atleta no puso lo marca su grupo (`materialQueRige`, fail-soft).
      const delGrupo = await leerMaterialDelGrupoDelAtleta(supabase, athleteId);
      availableEquipment = availableGymEquipment(
        materialQueRige(parseEquipmentProfile(row?.equipment_profile), delGrupo?.material).perfil,
      );
    }
  }

  // 4b. J1 · DÍA DE CARRERA RESERVADO — la fuerza TAMBIÉN respeta la reserva:
  //     ni el día de un evento (la carrera ES la sesión) ni la víspera
  //     blindada del evento objetivo (una sesión de gimnasio nunca es la
  //     activación suave pre-carrera) reciben fuerza. FAIL-SOFT: si los
  //     eventos no se pueden leer, el mapa llega vacío y la colocación es la
  //     de siempre. Misma fuente que assignCatalogWorkouts
  //     (reserva-dia-de-carrera.ts): los dos motores no pueden divergir.
  const reservasDeCarrera = await cargarReservasDeCarrera(
    supabase,
    athleteId,
    periodizationId,
    micros.map((m) => ({ id: m.id, week_start: m.week_start })),
  );

  // 5. PELDANO = semana dentro del mesociclo (0-based, por fecha). Es el
  //    contrato de fase 2b: la escalera de fuerza avanza con la semana del
  //    bloque y se acota arriba (strengthDoseForStep) en los mesociclos largos.
  //    `weekIndexByMicro` es esa POSICION real; el peldano de cada semana sale
  //    mas abajo de `strengthStepForWeek`, que la manda al peldano 0 en la
  //    DESCARGA (decision del entrenador 2026-10-19).
  const weekIndexByMicro = new Map<string, number>();
  const byMeso = new Map<string, typeof micros>();
  for (const m of micros) {
    const arr = byMeso.get(m.mesocycle_id);
    if (arr) arr.push(m);
    else byMeso.set(m.mesocycle_id, [m]);
  }
  for (const arr of byMeso.values()) {
    [...arr]
      .sort((a, b) => a.week_start.localeCompare(b.week_start))
      .forEach((m, i) => weekIndexByMicro.set(m.id, i));
  }
  // ¿Que semanas son de descarga? La MISMA respuesta que la escalera de
  // resistencia (tipo persistido, o derivado si esta a NULL; fail-soft).
  const deloadByMicro = await resolveDeloadByMicrocycle(
    supabase,
    periodizationId,
    mesos.map((m) => ({ id: m.id, phaseCode: phaseCodeByMeso.get(m.id) })),
    micros,
    "assignStrengthSessions",
  );

  // 6. Fuerza que YA existe: (microciclo, fecha) que no hay que volver a crear.
  //    Solo cuentan las filas que son de fuerza de VERDAD — sin workout, sin
  //    sesion de biblioteca y con titulo de dosis— para no confundirlas con el
  //    texto libre del coach ni con una sesion asignada a mano.
  const { data: existing } = await supabase
    .from("workout_assignments")
    .select("microcycle_id, scheduled_date, workout_id, session_id, custom_description, status")
    .in("microcycle_id", microIds)
    .eq("status", "planned");
  const alreadyPlaced = new Set<string>();
  const alreadyByMicro = new Map<string, number>();
  for (const a of (existing ?? []) as Array<{
    microcycle_id: string;
    scheduled_date: string;
    workout_id: number | null;
    session_id: string | null;
    custom_description: string | null;
  }>) {
    if (a.workout_id != null || a.session_id != null) continue;
    if (!isStrengthDoseTitle(a.custom_description)) continue;
    alreadyPlaced.add(`${a.microcycle_id}|${a.scheduled_date}`);
    alreadyByMicro.set(a.microcycle_id, (alreadyByMicro.get(a.microcycle_id) ?? 0) + 1);
  }

  // 6b. SEMANAS DEL ENTRENADOR: una semana con algún entreno suyo no recibe
  //     fuerza del motor (la suya propia no cuenta: `esFuerzaDelMotor`). Si no
  //     se puede leer, no se coloca nada — a ciegas sería sumarse encima.
  const delEntrenador = await cargarSemanasDelEntrenador(
    supabase,
    micros
      .filter((m) => (gymSessionsByMicro.get(m.id) ?? 0) > 0 && (!enAlcance || enAlcance.has(m.id)))
      .map((m) => m.id),
  );
  if (!delEntrenador.ok) return { ok: false, error: delEntrenador.error };
  let semanasDelEntrenadorExcluidas = 0;

  // 6c. COMPLETAR: los días de esa semana que ya tienen algo (cualquier fila,
  //     cualquier estado). Si no se pueden leer, no se coloca fuerza en ella.
  let diasOcupadosCompletar: Set<number> | null = null;
  if (completarSemanaId) {
    const micro = micros.find((m) => m.id === completarSemanaId);
    const { data: ya, error: yaErr } = await supabase
      .from("workout_assignments")
      .select("scheduled_date")
      .eq("microcycle_id", completarSemanaId);
    if (yaErr) return { ok: false, error: yaErr.message };
    if (micro) {
      diasOcupadosCompletar = diasOcupados(
        micro.week_start,
        (ya ?? []) as Array<{ scheduled_date: string }>,
      );
    }
  }

  // 7. Filas.
  const schedByMicro = new Map<string, StrengthPlacementDay[]>();
  for (const w of weekSchedules ?? []) schedByMicro.set(w.microcycle_id, w.days);

  const rows: Array<{
    microcycle_id: string;
    workout_id: null;
    scheduled_date: string;
    status: string;
    planned_tss: null;
    planned_duration_s: null;
    custom_description: string;
    is_manual_override: true;
  }> = [];
  /**
   * Que EJERCICIOS lleva cada fila, indexado por su clave natural
   * `microcycle_id|scheduled_date`. Va aparte del `insert` porque no son
   * columnas de `workout_assignments`: se escriben en `strength_session_items`
   * cuando la insercion devuelve los ids.
   */
  const planByKey = new Map<
    string,
    {
      phase: StrengthPhase;
      step: number;
      rotationWeek: number;
      sessionIdx: number;
      availableEquipment: StrengthEquipment[] | undefined;
    }
  >();
  let skipped = 0;
  let weeks = 0;
  /** MINI SEMANA (F5) — ver StrengthAssignResult. */
  let semanasConGymDeLaMiniSemana = 0;
  let semanasConGymSobreElTope = 0;
  let gymDeLaMiniSemanaVetados = 0;
  /** GUARDA DEL PASADO — ver StrengthAssignResult. */
  let semanasVividasExcluidas = 0;
  const diasVividosSet = new Set<string>();

  for (const micro of micros) {
    const nGym = gymSessionsByMicro.get(micro.id) ?? 0;
    if (nGym <= 0) continue;
    // ALCANCE (§ del docblock): fuera de lo que esta pasada escribe, ni se
    // coloca ni se cuenta.
    if (enAlcance && !enAlcance.has(micro.id)) continue;
    // GUARDA DEL PASADO (§ del docblock): una semana VIVIDA es historia — la
    // fuerza no se resiembra ahí jamás, ni cuenta como semana con fuerza.
    if (isWeekLived(micro.week_start, today)) {
      semanasVividasExcluidas += 1;
      continue;
    }
    const completandoEsta = completarSemanaId === micro.id && diasOcupadosCompletar != null;
    if (delEntrenador.ids.has(micro.id) && !completandoEsta) {
      semanasDelEntrenadorExcluidas += 1;
      continue;
    }
    weeks += 1;

    // Ya cubierta esta semana (p.ej. segunda pasada del rellenado): ni se toca.
    const already = alreadyByMicro.get(micro.id) ?? 0;
    if (already >= nGym) {
      skipped += nGym;
      continue;
    }

    const phase = strengthPhaseByMeso.get(micro.mesocycle_id) ?? "aa";
    // Posicion REAL de la semana (rota las variantes) y peldano de la dosis:
    // en la DESCARGA vuelve al primero, salvo en mantenimiento.
    const weekIdx = weekIndexByMicro.get(micro.id) ?? 0;
    const step = strengthStepForWeek(weekIdx, {
      deload: deloadByMicro.get(micro.id) === true,
      mantenimiento: phase === "mantenimiento",
    });
    // Tope compartido dia/sesiones (fix "fuerza apilada" — ver docblock de
    // placeStrengthSessions): MISMO umbral que capSessionsByDays aplica a
    // natacion/ciclismo/carrera al sembrar la foto (seed-plan-volume-core.ts:
    // `phase === "taper" ? 1 : 2`) — en descarga, ningun dia (fuerza incluida)
    // deberia superar 1 sesion; el resto de fases, 2.
    const motorPhase = motorPhaseByMeso.get(micro.mesocycle_id) ?? "base";
    const maxSessionsPerDay = motorPhase === "taper" ? 1 : 2;
    const enduranceDays = schedByMicro.get(micro.id) ?? [];
    // J1: los días de evento y la víspera blindada del objetivo se quitan del
    // pool ANTES de colocar — un pool vacío (semana de carrera con agenda
    // mínima) simplemente no coloca fuerza esa semana, que es lo correcto.
    const reserva = reservasDeCarrera.get(micro.id);
    const diasVetadosPorCarrera =
      reserva && (reserva.diasReservados.length > 0 || reserva.diasBlindados.length > 0)
        ? new Set([...reserva.diasReservados, ...reserva.diasBlindados])
        : null;
    const weekDays = (diasVetadosPorCarrera
      ? availableDays.filter((d) => !diasVetadosPorCarrera.has(d))
      : availableDays
    ).filter((d) => !completandoEsta || !diasOcupadosCompletar!.has(d));
    // MINI SEMANA (F5, decision 13): si el bloque tiene gym en su mini semana,
    // SUS dias son los de gimnasio y el colocador no se llama. Lo vetado por el
    // atleta o por la carrera reservada (I3) no se coloca y se cuenta.
    const diasDeLaMiniSemana = gymMiniPorMeso.get(micro.mesocycle_id);
    let days: number[];
    if (diasDeLaMiniSemana) {
      const colocados = colocarGymDeLaMiniSemana(diasDeLaMiniSemana, weekDays);
      days = colocados.dias;
      gymDeLaMiniSemanaVetados += colocados.vetados;
      semanasConGymDeLaMiniSemana += 1;
      if (diasDeLaMiniSemana.length > (gymSembradoPorMicro.get(micro.id) ?? 0)) semanasConGymSobreElTope += 1;
    } else {
      days = placeStrengthSessions(
        enduranceDays,
        // Completar: solo la que falta; la que ya puso él descuenta.
        completandoEsta ? nGym - already : nGym,
        weekDays,
        maxSessionsPerDay,
      );
    }
    // AUDITORIA: la semana COMPLETA (endurance + la fuerza que se acaba de
    // colocar). `placeStrengthSessions` solo PREFIERE esquivar el dia duro y
    // solo PREFIERE respetar el tope: cuando no puede, lo rompe — y hasta
    // ahora lo hacia sin dejar rastro. Se mide sobre el resultado, no sobre
    // la intencion (ver countPlacementBreaches).
    {
      const weekPlaced: PlacedSession[] = [];
      for (const d of enduranceDays) {
        for (const s of d.sessions) {
          // `StrengthPlacementDay` solo declara la ZONA (es lo unico que esta
          // funcion necesitaba); para lo que se mide aqui —fuerza junto a dura
          // y tope por dia— la disciplina del endurance es indiferente.
          weekPlaced.push({ discipline: "resistencia", zone: s.zone, day: d.day });
        }
      }
      for (const d of days) {
        weekPlaced.push({ discipline: "gimnasio", zone: "-", day: d, strength: true });
      }
      const wb = countPlacementBreaches(weekPlaced, { maxSessionsPerDay });
      // Solo lo que la FUERZA aporta: lo del endurance ya lo contó su hermana
      // (assignCatalogWorkouts) y sumarlo aqui lo duplicaria.
      placementBreaches.strengthWithHard += wb.strengthWithHard;
      for (const det of wb.details) {
        if (!det.includes("fuerza")) continue;
        if (placementBreaches.details.length < 6) {
          placementBreaches.details.push(`semana del ${micro.week_start} — ${det}`);
        }
      }
      // El tope por dia SOLO cuenta aqui si lo rompe la fuerza (el endurance
      // solo llega a `maxSessionsPerDay`; el desborde por encima es la 3ª).
      //
      // EXCEPCION DOCTRINAL (entrenador 2026-08-16, ver reparto-gimnasio.ts):
      // una sesion de fuerza que COMPARTE dia con resistencia SUAVE (Z1/Z2) no
      // es un desborde — es el primer escalon del orden de cesion, y esta
      // medido que a >=3-6 h de separacion esa resistencia sale intacta (Doma &
      // Deakin 2014; Schumann 2022). La siembra de la foto ya cuenta con ello
      // (no le reserva hueco), asi que contarlo aqui como regla ROTA haria que
      // `calendario_ajustado` saltara en TODO plan de un atleta con agenda
      // justa — un aviso que salta siempre no informa de nada.
      //
      // Lo que SI sigue contando: dos sesiones de fuerza el mismo dia, fuerza
      // sobre un dia con una DURA (eso lo cuenta `strengthWithHard`, que no se
      // toca), fuerza en un dia con Z3+ y cualquier apilado en TAPER
      // (`maxSessionsPerDay === 1`: ahi no se comparte dia con nada).
      const comparteConSuave = (d: number): boolean => {
        if (maxSessionsPerDay < 2) return false;
        if (days.filter((x) => x === d).length !== 1) return false;
        const sesiones = enduranceDays.find((x) => x.day === d)?.sessions ?? [];
        return sesiones.length > 0 && sesiones.every((s) => esZonaCompartibleConFuerza(s.zone));
      };
      const overByStrength = [...new Set(days)].filter((d) => {
        if (comparteConSuave(d)) return false;
        const endurance = enduranceDays.find((x) => x.day === d)?.sessions.length ?? 0;
        const gym = days.filter((x) => x === d).length;
        return endurance + gym > maxSessionsPerDay;
      }).length;
      if (overByStrength > 0) {
        placementBreaches.overCapacity += overByStrength;
        if (placementBreaches.details.length < 6) {
          placementBreaches.details.push(
            `semana del ${micro.week_start} — la fuerza no cabia bajo el tope de ${maxSessionsPerDay} sesiones/dia y se apilo en ${overByStrength} dia(s)`,
          );
        }
      }
    }
    let sessionIdx = 0;
    for (const day of days) {
      const scheduledDate = shiftIso(micro.week_start, day - 1);
      // GUARDA DEL PASADO — grano de DÍA en la semana EN CURSO: ayer es
      // historia, hoy todavía es plan (mismo borde que el duplicado y que
      // assign-catalog-workouts). La sesión que caía ahí no se coloca.
      if (isDateLived(scheduledDate, today)) {
        diasVividosSet.add(scheduledDate);
        continue;
      }
      const key = `${micro.id}|${scheduledDate}`;
      // Completar: un día que ya tiene algo no recibe fuerza aunque el
      // colocador desborde a él.
      if (completandoEsta && diasOcupadosCompletar!.has(day)) {
        skipped += 1;
        continue;
      }
      if (alreadyPlaced.has(key)) {
        skipped += 1;
        continue;
      }
      alreadyPlaced.add(key);
      // El indice de sesion DENTRO de la semana rota el movimiento principal
      // entre rodilla y cadera dominante: el entrenador no hace sentadilla
      // pesada dos dias seguidos.
      planByKey.set(key, { phase, step, rotationWeek: weekIdx, sessionIdx, availableEquipment });
      // El TITULO sale de la sesion entera y no solo del peldano: en circuito
      // el entrenador escribe `R:25"/3m00`, en acumulado `R:1m30` (corpus
      // 2024-26). Mismo calculo puro que `insertStrengthItems`, asi que
      // titulo y ejercicios no pueden contarse cosas distintas.
      const sessionTitle = buildStrengthSessionPlan(phase, {
        stepIndex: step,
        rotationWeek: weekIdx,
        sessionIndexInWeek: sessionIdx,
        availableEquipment,
      }).title;
      sessionIdx += 1;
      rows.push({
        microcycle_id: micro.id,
        workout_id: null,
        scheduled_date: scheduledDate,
        status: "planned",
        // v1 sin dimension de carga para el gimnasio: `seed-plan-volume-core`
        // tampoco siembra horas de gym (planned_duration_s null). Poner un 0
        // seria mentir — para un entrenador "sin TSS" y "TSS cero" no son lo
        // mismo (ver queries.ts, contrato de planned_tss).
        planned_tss: null,
        planned_duration_s: null,
        custom_description: sessionTitle,
        // La fuerza es contenido prescrito por el entrenador (la dosis sale
        // de su escalera P12) -- nunca algo que el motor deba regenerar.
        is_manual_override: true,
      });
    }
  }

  if (rows.length === 0)
    return {
      ok: true,
      created: 0,
      skipped,
      weeks,
      items: 0,
      semanasVividasExcluidas,
      semanasDelEntrenadorExcluidas,
      diasVividosExcluidos: diasVividosSet.size,
      placementBreaches,
      semanasConGymDeLaMiniSemana,
      semanasConGymSobreElTope,
      gymDeLaMiniSemanaVetados,
    };

  let created = 0;
  let items = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    // `.select()` para recuperar los ids y poder colgar los ejercicios. Se pide
    // tambien la clave natural (microciclo, fecha) en vez de fiarse del orden
    // de vuelta de PostgREST, que no esta garantizado.
    const { data: inserted, error } = await supabase
      .from("workout_assignments")
      .insert(batch)
      .select("id, microcycle_id, scheduled_date");
    if (error) return { ok: false, error: error.message };
    created += batch.length;
    items += await insertStrengthItems(
      supabase,
      (inserted ?? []) as Array<{ id: string; microcycle_id: string; scheduled_date: string }>,
      planByKey,
    );
  }
  return {
    ok: true,
    created,
    skipped,
    weeks,
    items,
    semanasVividasExcluidas,
    semanasDelEntrenadorExcluidas,
    diasVividosExcluidos: diasVividosSet.size,
    placementBreaches,
    semanasConGymDeLaMiniSemana,
    semanasConGymSobreElTope,
    gymDeLaMiniSemanaVetados,
  };
}

/**
 * Fase de FUERZA de cada mesociclo — y, de paso, su meta-fase de motor CRUDA
 * (`motorPhaseByMeso`): el llamante la necesita para el tope compartido de
 * sesiones/dia (`descarga`/taper → 1, resto → 2, ver docblock de
 * `placeStrengthSessions`), y recalcularla aparte duplicaria el mismo salto
 * `phase_id` -> `training_phases.code` -> `motorPhaseFromTrainingPhaseCode`.
 *
 * Dos saltos: `mesocycles.phase_id` -> `training_phases.code` -> meta-fase del
 * motor -> fase de fuerza. El segundo salto necesita ademas el INDICE del
 * mesociclo dentro de su racha de fase, porque la doctrina distingue "base
 * (inicio)" = adaptacion anatomica de "base tardia" = fuerza maxima, y eso no
 * es una fase distinta en nuestro modelo (ver `strengthPhaseForMotorPhase`).
 *
 * No-fatal: si `training_phases` no responde, todos caen a `aa`/`base`, que
 * son los valores mas conservadores. Nunca prescribe pesado ni recorta el
 * tope de sesiones por error.
 */
export async function resolveStrengthPhases(
  supabase: SupabaseLike,
  mesos: ReadonlyArray<{ id: string; phase_id: number | null; order_index: number | null }>,
): Promise<{
  strengthPhaseByMeso: Map<string, StrengthPhase>;
  motorPhaseByMeso: Map<string, MotorPhase>;
  /** `training_phases.code` de cada mesociclo (para derivar la descarga). */
  phaseCodeByMeso: Map<string, string | null>;
}> {
  const strengthPhaseByMeso = new Map<string, StrengthPhase>();
  const motorPhaseByMeso = new Map<string, MotorPhase>();
  const phaseCodeByMeso = new Map<string, string | null>();

  const { data: phaseRows } = await supabase.from("training_phases").select("id, code");
  const codeById = new Map(
    ((phaseRows ?? []) as Array<{ id: number; code: string }>).map((p) => [p.id, p.code]),
  );

  // Orden real del plan. `order_index` nulo va al final, estable por id.
  const ordered = [...mesos].sort((a, b) => {
    const ai = a.order_index ?? Number.MAX_SAFE_INTEGER;
    const bi = b.order_index ?? Number.MAX_SAFE_INTEGER;
    return ai !== bi ? ai - bi : a.id.localeCompare(b.id);
  });

  // Indice dentro de la RACHA de la misma fase: base, base, especifico, ...
  // -> 0, 1, 0. Se reinicia al cambiar de fase, no al cambiar de mesociclo.
  let runPhaseId: number | null | undefined;
  let runIndex = 0;
  for (const m of ordered) {
    if (m.phase_id === runPhaseId) runIndex += 1;
    else {
      runPhaseId = m.phase_id;
      runIndex = 0;
    }
    const motor = motorPhaseFromTrainingPhaseCode(
      m.phase_id != null ? codeById.get(m.phase_id) : null,
    );
    motorPhaseByMeso.set(m.id, motor);
    phaseCodeByMeso.set(m.id, m.phase_id != null ? (codeById.get(m.phase_id) ?? null) : null);
    strengthPhaseByMeso.set(m.id, strengthPhaseForMotorPhase(motor, runIndex));
  }

  return { strengthPhaseByMeso, motorPhaseByMeso, phaseCodeByMeso };
}

/**
 * Escribe los EJERCICIOS de cada asignacion recien creada.
 *
 * FAIL-SOFT por diseno: si `strength_exercises` / `strength_session_items` no
 * estan desplegadas (error 42P01), devuelve 0 y la fuerza sigue llegando al
 * calendario con su `custom_description` — que es exactamente el comportamiento
 * de v1. Un catalogo sin desplegar no debe tumbar el rellenado de un plan
 * entero, igual que el resto de esta cadena es no-fatal por contrato de
 * `fillFotoGridCore`.
 */
async function insertStrengthItems(
  supabase: SupabaseLike,
  inserted: ReadonlyArray<{ id: string; microcycle_id: string; scheduled_date: string }>,
  planByKey: ReadonlyMap<
    string,
    {
      phase: StrengthPhase;
      step: number;
      rotationWeek: number;
      sessionIdx: number;
      availableEquipment: StrengthEquipment[] | undefined;
    }
  >,
): Promise<number> {
  if (inserted.length === 0) return 0;

  const { data: exRows, error: exError } = await supabase
    .from("strength_exercises")
    .select("id, code");
  if (exError || exRows == null) return 0;
  const idByCode = new Map(
    (exRows as Array<{ id: number; code: string }>).map((e) => [e.code, e.id]),
  );
  if (idByCode.size === 0) return 0;

  const itemRows: Array<{
    assignment_id: string;
    exercise_id: number;
    ord: number;
    sets: number;
    reps: number | null;
    duration_s: number | null;
    pct_1rm: number | null;
    rest_s: number;
    principal: boolean;
  }> = [];

  for (const row of inserted) {
    const plan = planByKey.get(`${row.microcycle_id}|${row.scheduled_date}`);
    if (!plan) continue;
    const session = buildStrengthSession(plan.phase, {
      stepIndex: plan.step,
      rotationWeek: plan.rotationWeek,
      sessionIndexInWeek: plan.sessionIdx,
      availableEquipment: plan.availableEquipment,
    });
    let ord = 0;
    for (const item of session) {
      const exerciseId = idByCode.get(item.exerciseCode);
      // Un code del catalogo TS que no esta en BD significa seed desactualizado
      // (p. ej. la cargada antes de aplicar 20261018200000). Se salta la linea
      // en vez de romper: mejor una sesion incompleta que un plan sin fuerza.
      // `ord` se RENUMERA sobre lo que queda para no dejar huecos.
      if (exerciseId == null) continue;
      ord += 1;
      itemRows.push({
        assignment_id: row.id,
        exercise_id: exerciseId,
        ord,
        sets: item.sets,
        reps: item.reps,
        duration_s: item.durationS,
        pct_1rm: item.pct1rm,
        rest_s: item.restS,
        principal: item.principal,
      });
    }
  }

  if (itemRows.length === 0) return 0;

  let written = 0;
  for (let i = 0; i < itemRows.length; i += 500) {
    const batch = itemRows.slice(i, i + 500);
    const { error } = await supabase.from("strength_session_items").insert(batch);
    if (error) return written;
    written += batch.length;
  }
  return written;
}
