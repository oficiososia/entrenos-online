"use server";

/**
 * Server actions de periodizaciones, en cuatro grupos: crear, editar y borrar un plan
 * (createPeriodization, updatePeriodization, deletePeriodization); mesociclos y
 * microciclos (updateMesocycle, updateMicrocycleTargetTss); asignaciones
 * (assignWorkout, assignSession, updateAssignment, deleteAssignment,
 * acceptGeneratedAssignment, rejectGeneratedAssignment, moveAssignment);
 * y duplicación de una semana a una o varias semanas, con progresión
 * (duplicateMicrocycleAssignments, previewDuplicateWeeks — finas, delegan en
 * lib/periodization/duplicar-semanas.ts).
 *
 * Contiene lógica propia que no está en lib/: la orquestación de createPeriodization
 * (unas 600 líneas de siembra y contexto del atleta) y moveAssignment. El resto
 * delega en lib/periodization.
 * Las llaman components/periodization/ (la semana editable del mapa:
 * assignment-detail-sheet, duplicate-week-dialog, entre otros) y los hermanos
 * template-actions.ts y edit-assignment-actions.ts. Desde el 15-oct-2026 (la
 * pantalla del plan y el alta conversacional se retiraron: un plan se crea,
 * se fecha y se borra desde el mapa) `createPeriodization`,
 * `updatePeriodization` y `deletePeriodization` no tienen llamante en la app.
 */

import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import {
  assignSessionSchema,
  assignmentCreateSchema,
  assignmentUpdateSchema,
  mesocycleUpdateSchema,
  microcycleTargetTssSchema,
  periodizationCreateSchema,
  periodizationUpdateSchema,
  firstZodMessage,
} from "@/lib/schemas";
import {
  enumerateWeekStarts,
  formatDate,
  getISOWeekStart,
  parseDate,
} from "@/lib/periodization/utils";
import {
  seedMicrocycleZoneTargets,
  type ZoneEmphasisContext,
} from "@/lib/methodologies/seed-zone-targets";
import {
  distanceToBand,
  type DistanceBand,
} from "@/lib/periodization/zone-emphasis";
import {
  describeTargetEventAmbiguity,
  selectPlanTargetEvent,
} from "@/lib/periodization/resolve-target-event";
import type { BlockMode } from "@/lib/periodization/block-modes";
import {
  computeGapNormalizado,
  type Discipline,
  type Modality,
} from "@/lib/periodization/discipline-volume";
import {
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
} from "@/lib/periodization/seed-plan-volume-core";
import {
  disciplinesForModality,
  resolverModalidad,
} from "@/lib/periodization/modalidad";
import { proposeBlockObjectives } from "@/lib/periodization/propose-block-objectives";
import {
  isMissingColumnError,
  isMissingRelationError,
} from "@/lib/periodization/validation-queue";
import { seedDayPreferencesFromCoachPattern } from "@/lib/periodization/coach-week-pattern";
import { reseedPlanZoneTargets } from "@/lib/periodization/reseed-zone-targets";
import {
  duplicarSemanas,
  previsualizarDuplicado,
  type EleccionDeSesion,
  type PrevisualizacionSemana,
  type ResultadoDuplicado,
} from "@/lib/periodization/duplicar-semanas";
import type { EscalerasParaElegir } from "@/lib/periodization/proyectar-semana";
import { conLote, planDeLaSemana } from "@/lib/periodization/lotes-deshacer";
import { antesDeTocarFila, registrarCambioIndividual } from "@/lib/grupos/plan-del-grupo-escritura";

export type ActionResult<T = void> =
  | {
      ok: true;
      data?: T;
      /**
       * Aviso NO-fatal: la operación principal SÍ salió bien, pero un paso
       * secundario/best-effort falló y el coach debería saberlo (en vez de creer
       * que todo quedó perfecto). Ej.: createPeriodization crea el plan pero no
       * pudo sembrar la propuesta de objetivos de bloque. Aditivo y opcional —
       * ninguna action existente lo fija ni lo lee, así que no cambia el
       * comportamiento de quien no lo consulte.
       */
      warning?: string;
    }
  | {
      ok: false;
      error: string;
      /**
       * Obj6 completo: presente y `"missing_column"` SOLO cuando el fallo es
       * el caso defensivo pre-deploy (supabase/migrations/
       * 20260718090000_workout_assignments_generated_status.sql sin aplicar
       * todavía). Discriminante opcional y aditivo — ninguna action existente
       * lo fija ni lo lee, así que no cambia su comportamiento. El panel
       * (ValidationQueuePanel) lo usa para distinguir "columna no
       * desplegada todavía" (deshabilitar Aceptar de forma permanente en
       * esta sesión) de cualquier otro error (transitorio, se puede
       * reintentar).
       */
      code?: "missing_column";
      /**
       * GUARDAR NO DESTRUYE (lib/workouts/structure-loss.ts): el guardado se ha
       * parado porque habría reducido lo que ya estaba guardado. `error` ya
       * lleva el número dentro; esto deja a la UI ofrecer "guardar igualmente"
       * sin parsear el mensaje. Aditivo y opcional, como `code`.
       */
      perdida?: { resumen: string };
    };

// ---------------------------------------------------------------------------
// createPeriodization
// ---------------------------------------------------------------------------

interface CreatePayload {
  athlete_id: string;
  name: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  /**
   * Preferencias/restricciones en lenguaje natural que alimentan LITERALMENTE
   * el prompt del copiloto que diseña el plan (lib/ai/periodization-draft-prompt.ts).
   * Columna propia `periodizations.preferences_text` — DISTINTA de `notes`
   * (memoria libre del coach, la IA no la lee). Opcional: los llamantes que no
   * la manden (p. ej. el diálogo clásico, que no tiene este campo) se
   * comportan igual que antes (columna null).
   */
  preferences_text?: string | null;
  methodology_id?: string | null;
  mesocycles: Array<{
    phase_code: string;
    start_date: string;
    end_date: string;
    weekly_hours_target: number | null;
  }>;
  /**
   * Evento OBJETIVO declarado en el BORRADOR (deporte + distancia), tal y como
   * está en el lienzo/formulario en el instante de crear. Opcionales: sin ellos
   * el comportamiento es el de siempre (banda resuelta desde
   * `athlete_goal_events`). Con ellos, la banda de distancia con la que se
   * SIEMBRAN los %zona y se PROPONEN los objetivos de bloque sale del borrador,
   * que es la única fuente que ya sabe la distancia en este punto del flujo
   * (la carrera se enlaza DESPUÉS, ver periodizationCreateSchema en lib/schemas).
   */
  event_sport?: string | null;
  event_distance?: string | null;
}

/**
 * MEDICIÓN TEMPORAL (TAREA 1 — paralelización de createPeriodization, ver
 * engram topic_key architecture/periodization-async-creation). Timing por
 * tramo con `performance.now()`, logueado al final en UNA línea `[TIMING]`
 * fácil de grepear en los logs del servidor (`console.time`/`console.timeEnd`
 * habría dejado 8-10 líneas sueltas intercaladas con el resto del log). Vive
 * aquí — no en un módulo de lib/ — porque es puramente instrumental: un
 * helper interno de esta función, no una pieza de dominio reutilizable.
 *
 * DEJADO EN PRODUCCIÓN A PROPÓSITO (no es código desechable): antes de este
 * cambio no había NINGÚN dato real sobre dónde se iba el tiempo de crear un
 * plan — solo la impresión del coach de que "tarda". Con esto, la próxima vez
 * que alguien pregunte "¿por qué tarda X?" hay logs, no que releer código.
 *
 * INTERRUPTOR (apagado por defecto): el repo no tiene ningún mecanismo de
 * logging condicional/flags de depuración ya existente (comprobado: no hay
 * `DEBUG`/`NEXT_PUBLIC_DEBUG` en uso, y `lib/logger.ts` es un logger
 * estructurado SIEMPRE activo pensado para eventos de producción, no un
 * gate de depuración) — así que este interruptor es mínimo y local a este
 * módulo, no un mecanismo nuevo en paralelo a algo ya existente.
 *
 * Se activa con la variable de entorno `DEBUG_TIMING` a `1` o `true` — p.ej.
 * añadiendo `DEBUG_TIMING=1` a `.env.local`, o al vuelo:
 * `DEBUG_TIMING=1 npm run dev`. Sin ella, `mark()`/`report()` son no-ops:
 * cero líneas `[TIMING]` en los logs y cero coste (ni siquiera se llama a
 * `performance.now()`).
 */
const TIMING_ENABLED =
  process.env.DEBUG_TIMING === "1" || process.env.DEBUG_TIMING === "true";

function startTimings() {
  const marks: Array<{ label: string; ms: number }> = [];
  let last = performance.now();
  return {
    mark(label: string) {
      if (!TIMING_ENABLED) return;
      const now = performance.now();
      marks.push({ label, ms: Math.round((now - last) * 10) / 10 });
      last = now;
    },
    report(totalStart: number) {
      if (!TIMING_ENABLED) return;
      const total = Math.round((performance.now() - totalStart) * 10) / 10;
      console.log(
        `[TIMING][createPeriodization] total=${total}ms`,
        marks.map((m) => `${m.label}=${m.ms}ms`).join(" | "),
      );
    },
  };
}

export async function createPeriodization(
  payload: CreatePayload,
): Promise<ActionResult<{ id: string }>> {
  const __t0 = performance.now();
  const timings = startTimings();
  const parsed = periodizationCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }
  const data = parsed.data;

  if (data.start_date > data.end_date) {
    return { ok: false, error: "La fecha final debe ser posterior al inicio." };
  }

  const supabase = await createClient();
  timings.mark("createClient");

  // ---------------------------------------------------------------------
  // PARALELO (1/2): catálogo de fases, INSERT de la periodización, y TODO
  // el contexto del atleta (banda de distancia, limitador declarado, niveles
  // por disciplina, includes_gym). Las 6 operaciones son independientes entre
  // sí — ninguna necesita el RESULTADO de otra, solo `data` (el payload ya
  // parseado, disponible desde el principio de la función):
  //   - `training_phases` es un catálogo estático.
  //   - El INSERT de `periodizations` solo necesita `data`.
  //   - Las 4 piezas de contexto solo necesitan `data.athlete_id` (o
  //     `data.event_distance`/`event_sport`) — NINGUNA depende del id de la
  //     periodización que se está insertando en este mismo grupo. La única
  //     dependencia real (la rama SIN borrador de la banda de distancia
  //     necesita `created.id` para `selectPlanTargetEvent`) se resuelve
  //     DESPUÉS del await, con el resultado YA disponible — ver más abajo.
  // Antes: 6 round trips ENCADENADOS uno detrás de otro. Ahora: el tiempo de
  // este bloque es el del MÁS LENTO de los 6, no la suma.
  //
  // Cada pieza de contexto es RESILIENTE POR SU CUENTA (try/catch o .catch()
  // propios que devuelven el valor neutro de siempre) para que un fallo en
  // una NUNCA tumbe a las demás vía Promise.all — mismo criterio no-fatal que
  // el try/catch único que envolvía todo esto antes, pero más fino: antes,
  // si p.ej. resolveDeclaredLimiter lanzaba, el resto del contexto (que ni
  // siquiera se había intentado, por ser secuencial) también caía a defaults;
  // ahora cada pieza que SÍ tuvo éxito se conserva.
  // ---------------------------------------------------------------------
  const phasesPromise = supabase.from("training_phases").select("id, code");

  const periodizationRow = {
    athlete_id: data.athlete_id,
    name: data.name,
    start_date: data.start_date,
    end_date: data.end_date,
    notes: data.notes ?? null,
    methodology_id: data.methodology_id ?? null,
  };
  // `preferences_text` (columna nueva, migración
  // supabase/migrations/20260809125251_periodization_preferences_text.sql)
  // puede no estar desplegada todavía en este entorno — DEFENSIVO: si el
  // INSERT falla por columna ausente (42703, isMissingColumnError), se
  // reintenta sin ese campo en vez de romper el alta del plan entero por una
  // columna opcional. El texto de preferencias se pierde SOLO en ese caso
  // transitorio (no es su única fuente: el coach lo tiene en el lienzo/chat);
  // en cuanto la migración esté desplegada, el camino normal lo guarda.
  const insertPromise = (async () => {
    let { data: created, error: insertErr } = await supabase
      .from("periodizations")
      .insert({
        ...periodizationRow,
        preferences_text: data.preferences_text ?? null,
      })
      .select("id")
      .single();
    if (insertErr && isMissingColumnError(insertErr)) {
      console.warn(
        "[createPeriodization] preferences_text sin desplegar todavía, reintentando sin ella",
      );
      ({ data: created, error: insertErr } = await supabase
        .from("periodizations")
        .insert(periodizationRow)
        .select("id")
        .single());
    }
    return { data: created, error: insertErr };
  })();

  // Banda de distancia + modalidad del evento OBJETIVO. Con ellas se SIEMBRAN
  // los %zona (congelados aquí; foto-fill solo reparte sesiones sobre ellos) y
  // se PROPONEN los objetivos de bloque. Dos fuentes, en este orden:
  //
  //  1. EL BORRADOR (`event_distance`/`event_sport` del payload). Es la fuente
  //     CORRECTA en creación: quien crea el plan ya eligió la distancia en el
  //     lienzo/formulario, y la carrera se escribe en `athlete_goal_events`
  //     DESPUÉS de esta función (upsertPeriodizationGoalEvent), así que la
  //     consulta de abajo NO puede verla todavía. Sin este camino, un atleta
  //     sin eventos previos creaba su Ironman con banda "all" → pico sembrado
  //     con la plantilla GENÉRICA (Z5 5.8 / Z6 4.4 / Z7 1.5, cuando long/peak
  //     es umbral) y objetivos propuestos con banda de calidad VO2 en los 4
  //     bloques. El borrador manda: no se "corrige" con la carrera de otro plan.
  //  2. Sin borrador (llamantes antiguos): `athlete_goal_events` vía
  //     selectPlanTargetEvent (lib/periodization/resolve-target-event.ts) — ese
  //     módulo documenta el bug que arregla (evs[0] arbitrario → Ironman+
  //     Olímpico sembraba el olímpico con banda "long", pico sin Z5) y es la
  //     MISMA función que usa lib/periodization/reseed-zone-targets.ts para
  //     re-sembrar planes ya creados con la banda equivocada.
  //
  // Devuelve la forma CRUDA de la rama sin borrador (`evs`) sin resolver
  // `selectPlanTargetEvent` todavía — esa función pura necesita `created.id`,
  // que en este punto se está resolviendo EN PARALELO (insertPromise, arriba)
  // y por tanto no está disponible aquí dentro. Se resuelve fuera, justo
  // después del await conjunto, sin ningún round trip adicional.
  const distanceCtxPromise = (async (): Promise<
    | { kind: "draft"; band: DistanceBand; sport: string | null; distance: string | null }
    | {
        kind: "fallback";
        evs: Array<{
          distance: string | null;
          periodization_id: string | null;
          sport: string | null;
          event_date: string | null;
          created_at?: string | null;
        }>;
      }
  > => {
    try {
      const draftDistance = data.event_distance ?? null;
      const draftSport = data.event_sport ?? null;
      if (draftDistance || draftSport) {
        // Devuelve el evento CRUDO: la modalidad ya no se resuelve aquí, porque
        // desde 2026-08-29 manda la FICHA del atleta y esta rama corre en
        // PARALELO a su lectura. Se resuelve abajo, después del await conjunto,
        // igual en las dos ramas (borrador y fallback por eventos).
        return {
          kind: "draft",
          band: distanceToBand(draftDistance),
          sport: draftSport,
          distance: draftDistance,
        };
      }
      // Sin borrador (ni distancia ni deporte): camino FALLBACK — consulta
      // `athlete_goal_events` porque este plan, en este instante, todavía no
      // tiene NINGÚN evento propio (se enlaza DESPUÉS, ver el comentario
      // grande más abajo). `created_at` viaja para que selectPlanTargetEvent
      // pueda desempatar por recencia cuando varios candidatos comparten
      // event_date con distinta distance — ver resolve-target-event.ts,
      // "SEGUNDO HERMANO DEL BUG" (caso real "Olimpico Vitoria Prueba 2").
      // Las carreras que CUENTAN para este atleta: si está en un grupo,
      // las del grupo (lib/grupos/quien-manda.ts — excepción → grupo → ficha).
      const { data: evRows } = await leerObjetivosEfectivos(
        supabase,
        data.athlete_id,
        "distance, periodization_id, sport, event_date, created_at",
      );
      return {
        kind: "fallback",
        evs: (evRows ?? []) as Array<{
          distance: string | null;
          periodization_id: string | null;
          sport: string | null;
          event_date: string | null;
          created_at?: string | null;
        }>,
      };
    } catch (err) {
      console.error(
        "[createPeriodization] resolve distance context (non-fatal)",
        err,
      );
      return { kind: "fallback", evs: [] };
    }
  })();

  const declaredLimiterPromise = resolveDeclaredLimiter(
    supabase,
    data.athlete_id,
  ).catch((err: unknown) => {
    console.error(
      "[createPeriodization] resolveDeclaredLimiter (non-fatal)",
      err,
    );
    return "none" as const;
  });
  const disciplineLevelsPromise = resolveDisciplineLevels(
    supabase,
    data.athlete_id,
  ).catch((err: unknown) => {
    console.error(
      "[createPeriodization] resolveDisciplineLevels (non-fatal)",
      err,
    );
    return {} as Partial<Record<Discipline, number>>;
  });
  // FICHA del atleta: gimnasio + MODALIDAD. La modalidad viaja en la MISMA
  // consulta que ya se hacía por `includes_gym` — cero round trips nuevos en un
  // camino que está medido con `timings.mark`.
  const fichaPromise = (async (): Promise<{
    includesGym: boolean;
    modality: string | null;
  }> => {
    try {
      const { data: athRow } = await supabase
        .from("athletes")
        .select("includes_gym, modality")
        .eq("id", data.athlete_id)
        .maybeSingle();
      const row = athRow as {
        includes_gym: boolean | null;
        modality: string | null;
      } | null;
      return {
        includesGym: row?.includes_gym ?? false,
        modality: row?.modality ?? null,
      };
    } catch (err) {
      console.error("[createPeriodization] ficha del atleta (non-fatal)", err);
      return { includesGym: false, modality: null };
    }
  })();

  const [
    { data: phases, error: phasesErr },
    { data: created, error: insertErr },
    distanceCtx,
    declaredLimiter,
    disciplineLevels,
    ficha,
  ] = await Promise.all([
    phasesPromise,
    insertPromise,
    distanceCtxPromise,
    declaredLimiterPromise,
    disciplineLevelsPromise,
    fichaPromise,
  ]);
  timings.mark(
    "parallel: phases + insert periodization + context (distance/limiter/levels/gym)",
  );

  if (phasesErr || !phases) {
    return { ok: false, error: "No se pudo cargar el catálogo de fases." };
  }
  const phaseIdByCode = new Map<string, number>();
  for (const p of phases) phaseIdByCode.set(p.code, p.id);

  if (insertErr || !created) {
    console.error("[createPeriodization] insert", insertErr);
    return {
      ok: false,
      error: "No hemos podido crear la periodización.",
    };
  }

  // Resolución FINAL de la banda de distancia — ahora que `created.id` (del
  // grupo paralelo de arriba) está disponible. Puro, sin I/O: la rama
  // "fallback" solo evalúa selectPlanTargetEvent sobre los `evs` que ya
  // trajo distanceCtxPromise; ningún round trip adicional aquí.
  //
  // Y la MODALIDAD ya no nace en un `"triathlon"` fijo: la dicta la ficha del
  // atleta y el evento solo la afina (`resolverModalidad`, modalidad.ts —
  // decisión del entrenador 2026-08-29). Antes esta variable arrancaba en
  // triatlón y solo la movía el evento, así que un corredor puro al que se le
  // creaba el plan antes de vincularle la carrera nacía con la semana tipo de
  // un triatleta.
  let planDistanceBand: DistanceBand = "all";
  let planEventSport: string | null = null;
  let planEventDistance: string | null = null;
  if (distanceCtx.kind === "draft") {
    planDistanceBand = distanceCtx.band;
    planEventSport = distanceCtx.sport;
    planEventDistance = distanceCtx.distance;
  } else {
    const evs = distanceCtx.evs;
    const linked = selectPlanTargetEvent(
      evs,
      created.id,
      data.start_date,
      data.end_date,
    );
    planDistanceBand = distanceToBand(linked?.distance ?? null);
    planEventSport = linked?.sport ?? null;
    planEventDistance = linked?.distance ?? null;
    // TRAZADO (no silencioso): varios eventos de este atleta comparten la
    // MISMA event_date que el elegido pero con DISTINTA distance — ambigüedad
    // real (ver resolve-target-event.ts). selectPlanTargetEvent ya desempató
    // por creado-más-reciente; esto solo lo deja en el log en vez de que
    // pase inadvertido, como pasó con "Olimpico Vitoria Prueba 2".
    const ambiguity = describeTargetEventAmbiguity(evs, linked);
    if (ambiguity) {
      console.warn(
        `[createPeriodization] selectPlanTargetEvent: ambiguedad real en athlete_id=${data.athlete_id} — ` +
          `${ambiguity.distances.length} distancias distintas (${ambiguity.distances.join(", ")}) comparten ` +
          `event_date=${ambiguity.event_date}. Sin borrador con el que resolverla, se eligió por creado-más-reciente: ` +
          `distance=${ambiguity.selected_distance ?? "custom"} (periodization_id=${created.id}).`,
      );
    }
  }

  // MODALIDAD EFECTIVA del plan: ficha del atleta → evento → asumida. Una sola
  // resolución para las dos ramas de arriba y para todo lo que cuelga de ella
  // (objetivos de bloque y semana tipo). El AVISO al coach cuando no la dice
  // nadie (`modalidad_asumida`) lo emite el motor de la foto, que resuelve con
  // esta misma función y por tanto no puede contradecir a esto.
  const planModality: Modality = resolverModalidad({
    fichaModality: ficha.modality,
    eventSport: planEventSport,
    eventDistance: planEventDistance,
  }).modality;

  // Propuesta del copiloto por bloque (idempotente: al crear todo está vacío, así
  // que se propone todo; nunca pisaría un valor ya fijado). Cada mesociclo se
  // identifica por su índice, que coincide con order_index más abajo.
  const proposals = proposeBlockObjectives(
    data.mesocycles.map((m, idx) => ({ key: idx, phaseCode: m.phase_code })),
    {
      distanceBand: planDistanceBand,
      modality: planModality,
      includesGym: ficha.includesGym,
    },
  );
  const proposalByIndex = new Map(proposals.map((p) => [p.key, p]));
  timings.mark("proposeBlockObjectives (in-memory)");

  // Build phase_code-per-meso for later auto-seed (index maps to mesocycle order)
  const mesoPhaseCodeByIdx: string[] = data.mesocycles.map((m) => m.phase_code);

  // Insert mesocycles
  const mesoRows = data.mesocycles.map((m, idx) => {
    const pid = phaseIdByCode.get(m.phase_code);
    if (pid == null) {
      return null;
    }
    const proposal = proposalByIndex.get(idx);
    return {
      periodization_id: created.id,
      phase_id: pid,
      start_date: m.start_date,
      end_date: m.end_date,
      order_index: idx,
      weekly_hours_target: m.weekly_hours_target ?? null,
      // El copiloto PROPONE el modo (por fase) ya puesto, para que la pantalla
      // de objetivos salga rellena y el coach revise en vez de partir de 4
      // tarjetas en blanco. El limitador NO se copia: NULL = el bloque hereda
      // el de la ficha (resolveEffectiveLimiterDiscipline); copiarlo lo
      // congelaba. No es un candado: el coach los cambia y su valor manda (el
      // seed y el recompute los leen de BD). Ambas columnas son de
      // 20260714130000_mesocycle_block_mode.sql.
      coach_block_mode: proposal?.mode ?? null,
      coach_limiter_discipline: proposal?.limiter ?? null,
    };
  });

  const validRows = mesoRows.filter(
    (r): r is NonNullable<typeof r> => r !== null,
  );
  if (validRows.length === 0) {
    return { ok: false, error: "Fases no válidas en los mesociclos." };
  }

  const { data: insertedMesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .insert(validRows)
    .select("id, start_date, end_date, order_index, coach_block_mode");
  timings.mark("insert mesocycles");

  if (mesoErr || !insertedMesos) {
    console.error("[createPeriodization] mesocycles", mesoErr);
    timings.report(__t0);
    // Best-effort cleanup
    await supabase.from("periodizations").delete().eq("id", created.id);
    return {
      ok: false,
      error: "No hemos podido crear los mesociclos.",
    };
  }

  // For each mesocycle, insert microcycles (one per ISO week intersecting it)
  const microRows: Array<{
    mesocycle_id: string;
    week_start: string;
  }> = [];
  // Track which mesocycle_id maps to which phase_code (for auto-seed)
  const mesoIdToPhaseCode = new Map<string, string>();
  // Increment 2 (modos de bloque, mesocycles.coach_block_mode): el seed lee el
  // modo POR MESOCICLO de BD en vez de recibir un unico modo plano. Hoy la
  // rejilla de creacion (mesocyclePlanSchema) no ofrece un selector de modo
  // por bloque -- estas filas recien insertadas siempre traen
  // coach_block_mode=NULL -- pero se lee igual (en vez de asumir null) para
  // que el pathway sea el mismo que el de un plan existente y no quede
  // "muerto" si algun dia la rejilla de creacion añade el selector. Ausencia
  // total = comportamiento identico a antes de este incremento.
  const mesoIdToBlockMode = new Map<string, BlockMode | null>();
  for (const m of insertedMesos) {
    const phaseCode = mesoPhaseCodeByIdx[m.order_index] ?? "base";
    mesoIdToPhaseCode.set(m.id, phaseCode);
    mesoIdToBlockMode.set(
      m.id,
      (m.coach_block_mode ?? null) as BlockMode | null,
    );
    const weeks = enumerateWeekStarts(
      parseDate(m.start_date),
      parseDate(m.end_date),
    );
    for (const w of weeks) {
      microRows.push({
        mesocycle_id: m.id,
        week_start: formatDate(w),
      });
    }
  }

  // ---------------------------------------------------------------------
  // PARALELO (2/2): microciclos, intención por disciplina, y semana-tipo del
  // coach. Las 3 son independientes entre sí — ninguna lee lo que otra
  // escribe:
  //   - microciclos necesita `microRows` (ya construido arriba, sin I/O).
  //   - mesocycle_discipline_intent necesita `insertedMesos` (mismo insert de
  //     mesociclos de más arriba, YA resuelto a estas alturas).
  //   - la semana-tipo del coach ni siquiera necesita insertedMesos: solo
  //     `created.id` + `planModality`, disponibles desde el bloque paralelo
  //     anterior. Se agrupa aquí porque no hay ganancia en adelantarla más
  //     (dependía del mismo punto de partida que las otras dos) y mantiene
  //     el código en dos bloques paralelos claros en vez de tres escalonados.
  // seedMicrocycleZoneTargets (más abajo) SÍ depende de insertedMicroIds —
  // por eso queda FUERA de este grupo y espera a que resuelva.
  //
  // Si microciclos falla, se hace ROLLBACK (delete periodizations) igual que
  // antes. El ON DELETE CASCADE (mesocycles→microcycles,
  // mesocycles→mesocycle_discipline_intent, periodizations→
  // periodization_day_preferences — las tres verificadas en sus migraciones)
  // limpia cualquier fila que las otras dos ramas hubieran llegado a escribir
  // en el mismo instante, así que el rollback sigue siendo completo aunque
  // ahora las tres se disparen a la vez en vez de en cadena.
  // ---------------------------------------------------------------------
  const microcyclesPromise = (async (): Promise<
    | { ok: true; microIds: Array<{ id: string; mesocycle_id: string }> }
    | { ok: false; error: unknown }
  > => {
    if (microRows.length === 0) return { ok: true, microIds: [] };
    const { data: insertedMicros, error: microErr } = await supabase
      .from("microcycles")
      .insert(microRows)
      .select("id, mesocycle_id");
    if (microErr) return { ok: false, error: microErr };
    return {
      ok: true,
      microIds: (insertedMicros ?? []) as Array<{
        id: string;
        mesocycle_id: string;
      }>,
    };
  })();

  // El copiloto PROPONE la intención por disciplina de cada bloque: activa las
  // disciplinas que el atleta practica (su modalidad + fuerza si la incluye),
  // con énfasis NEUTRO (0) y banda de calidad por distancia. Es un punto de
  // partida para que el coach revise, no rellene en blanco. Al crear, cada
  // bloque llega sin filas, así que se INSERTA (no upsert): idempotente por
  // construcción — no puede pisar intención previa porque no la hay.
  //
  // DEFENSIVO (igual que fetchBlockDisciplineIntents/saveBlockIntents): si la
  // tabla mesocycle_discipline_intent aún no existe (42P01), se omite la
  // propuesta por disciplina sin romper la creación del plan.
  //
  // Devuelve el aviso que se DEVUELVE al coach si la propuesta de objetivos no
  // pudo sembrarse. DECISIÓN (F5): warning, NO rollback. El plan (periodización
  // + mesos + microciclos) ya está creado y es plenamente usable; revertirlo
  // por un paso best-effort dejaría al coach sin plan por un fallo secundario.
  const disciplineIntentPromise = (async (): Promise<string | undefined> => {
    if (insertedMesos.length === 0) return undefined;
    const now = new Date().toISOString();
    const intentRows = insertedMesos.flatMap((m) => {
      const proposal = proposalByIndex.get(m.order_index);
      return (proposal?.disciplineIntents ?? []).map((d) => ({
        mesocycle_id: m.id,
        discipline_code: d.disciplineCode,
        intent_text: d.intentText,
        quality_emphasis: d.qualityEmphasis,
        quality_band: d.qualityBand,
        updated_at: now,
      }));
    });
    if (intentRows.length === 0) return undefined;
    const { error: intentErr } = await supabase
      .from("mesocycle_discipline_intent")
      .insert(intentRows);
    if (intentErr && !isMissingRelationError(intentErr)) {
      // No-fatal: el plan ya está creado y es usable; el coach puede fijar la
      // intención a mano. Se registra Y se reporta al coach (warning en el
      // resultado) en vez de tragarse el fallo. Tabla sin desplegar todavía
      // (42P01, isMissingRelationError) NO es un aviso: es el fallback
      // defensivo pre-deploy, esperado y silencioso.
      console.error(
        "[createPeriodization] propose discipline intents (non-fatal)",
        intentErr,
      );
      return "El plan se creó, pero no pudimos proponer los objetivos por bloque. Revísalos y complétalos a mano.";
    }
    return undefined;
  })();

  // SEMANA TIPO del coach → patrón de días del plan. Si el coach tiene default
  // declarado (coach_week_pattern, migración 20260803110000), el plan NACE con
  // él copiado a periodization_day_preferences — deja de repetirse plan a plan.
  // Solo las disciplinas que este plan entrena (planModality, resuelta arriba
  // para la propuesta de objetivos), y SIN pisar preferencias explícitas: la
  // siembra rellena únicamente pares disciplina×tipo vacíos y escribe con ON
  // CONFLICT DO NOTHING (si otro flujo del alta fijó un pin, el suyo gana).
  // Fail-soft integral (el helper nunca lanza): tabla sin desplegar (42P01),
  // sin patrón, o cualquier fallo → se omite con console.warn como mucho; el
  // alta del plan JAMÁS se bloquea por esto. try/catch de cinturón por si
  // acaso, mismo criterio no-fatal que los bloques vecinos.
  const dayPreferencesPromise = (async (): Promise<void> => {
    try {
      await seedDayPreferencesFromCoachPattern(supabase, {
        periodizationId: created.id,
        planDisciplines: disciplinesForModality(planModality),
      });
    } catch (err) {
      console.warn(
        "[createPeriodization] seed semana tipo del coach (non-fatal)",
        err,
      );
    }
  })();

  const [microResult, intentWarning] = await Promise.all([
    microcyclesPromise,
    disciplineIntentPromise,
    dayPreferencesPromise,
  ]);
  timings.mark(
    "parallel: insert microcycles + insert mesocycle_discipline_intent + seedDayPreferencesFromCoachPattern",
  );

  if (!microResult.ok) {
    console.error("[createPeriodization] microcycles", microResult.error);
    timings.report(__t0);
    // Rollback: borrar la periodizacion arrastra por FK ON DELETE CASCADE
    // los mesocycles (mesocycles.periodization_id) y a su vez los
    // microcycles (microcycles.mesocycle_id). Evita dejar mesos y la
    // periodizacion huerfanos sin microciclos.
    await supabase.from("periodizations").delete().eq("id", created.id);
    return {
      ok: false,
      error: "No hemos podido crear los microciclos.",
    };
  }
  const insertedMicroIds = microResult.microIds;

  // -------------------------------------------------------------------------
  // Auto-seed microcycle_zone_targets if a methodology was chosen.
  // Extracted to seedMicrocycleZoneTargets (lib/methodologies/seed-zone-targets.ts)
  // so every caller exercises the EXACT same code path.
  // Previously this inline block inserted a non-existent `source` column, which
  // silently failed every seed → periodizations with zero zone targets.
  //
  // Fase 3 (motor de individualizacion): resuelve el contexto de enfasis de
  // zona (banda de distancia del evento + limitador declarado + brecha de
  // nivel) y lo pasa al seed para que module el % base por
  // fase/metodologia/distancia y aplique el sesgo limitador->zona (P1.3), el
  // MISMO gap_normalizado que usa el sesgo de volumen (D-A, seed-plan-volume-core.ts).
  // Falla no-fatal: si algo aqui no resuelve, se sigue sembrando el % base sin
  // ajustar (mismo comportamiento que antes de Fase 3).
  // -------------------------------------------------------------------------
  if (data.methodology_id && insertedMicroIds.length > 0) {
    // Reusa el contexto ya resuelto arriba (banda de distancia + limitador
    // declarado + niveles) — mismo gap_normalizado que el sesgo de volumen
    // (D-A). El emphasisContext se construye SIEMPRE (aunque el contexto cayera
    // a defaults): sin él, seedMicrocycleZoneTargets ignoraría el modo de
    // bloque propuesto y sembraría el % crudo. Con él, los modos que el
    // copiloto acaba de proponer moldean el reparto de zona desde el minuto 0.
    const { gapNormalizado } = computeGapNormalizado(
      declaredLimiter,
      disciplineLevels,
    );
    const emphasisContext: ZoneEmphasisContext = {
      distanceBand: planDistanceBand,
      limiterDiscipline: declaredLimiter,
      limiterGapNormalizado: gapNormalizado,
    };

    const seed = await seedMicrocycleZoneTargets(
      supabase,
      data.methodology_id,
      insertedMicroIds,
      mesoIdToPhaseCode,
      emphasisContext,
      mesoIdToBlockMode,
    );
    if (seed.error) {
      console.error(
        "[createPeriodization] seedMicrocycleZoneTargets",
        seed.error,
      );
      // Non-fatal — don't roll back; the periodization is still usable.
    }
  }
  timings.mark("seedMicrocycleZoneTargets");

  revalidatePath("/periodization", "page");
  revalidatePath(`/athletes/${data.athlete_id}`, "page");
  timings.mark("revalidatePath x2");
  timings.report(__t0);
  return {
    ok: true,
    data: { id: created.id },
    ...(intentWarning ? { warning: intentWarning } : {}),
  };
}

// ---------------------------------------------------------------------------
// updatePeriodization
// ---------------------------------------------------------------------------

export async function updatePeriodization(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const raw = {
    name: String(formData.get("name") ?? ""),
    start_date: String(formData.get("start_date") ?? ""),
    end_date: String(formData.get("end_date") ?? ""),
    notes: formData.get("notes"),
    preferences_text: formData.get("preferences_text"),
    methodology_id: formData.get("methodology_id"),
  };
  const parsed = periodizationUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  // Defensa en profundidad: sesión explícita en la capa app (la RLS ya restringe
  // por periodizations→athletes.coach_id, esto es el cinturón).
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();

  // La metodología ANTES de guardar. Se lee aquí, no después, porque el UPDATE
  // la pisa: sin este valor no hay forma de saber si el coach acaba de
  // ASIGNARLE una metodología al plan (null → Cejuela) o solo ha cambiado el
  // nombre teniendo ya una. Un fallo de lectura NO bloquea la edición (es un
  // dato para decidir un paso secundario), pero sí se anota: con `undefined`
  // no se re-siembra, y el warning se lo dice al coach en vez de dejarle un
  // plan a medias en silencio.
  const { data: beforeRow, error: beforeErr } = await supabase
    .from("periodizations")
    .select("methodology_id")
    .eq("id", id)
    .maybeSingle();
  if (beforeErr) {
    console.error("[updatePeriodization] lectura de methodology_id previa", beforeErr);
  }
  const previousMethodologyId: string | null | undefined = beforeErr
    ? undefined
    : ((beforeRow as { methodology_id: string | null } | null)?.methodology_id ?? null);

  // `.select("id")`: filas realmente actualizadas. Vacío = id inexistente/ajeno
  // (RLS lo oculta) → error claro en vez de un `{ok:true}` que hace que la UI se
  // comporte como si hubiera guardado.
  const baseUpdateRow = {
    name: parsed.data.name,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date,
    notes: parsed.data.notes ?? null,
    methodology_id: parsed.data.methodology_id ?? null,
  };
  // `preferences_text` (migración 20260809125251_periodization_preferences_text.sql)
  // puede no estar desplegada todavía — mismo patrón defensivo que el INSERT de
  // createPeriodization: si el UPDATE falla por columna ausente, se reintenta
  // sin ese campo (el resto de la edición SÍ se guarda) en vez de bloquear
  // "Guardar" entero por un campo opcional nuevo.
  let { data, error } = await supabase
    .from("periodizations")
    .update({
      ...baseUpdateRow,
      preferences_text: parsed.data.preferences_text ?? null,
    })
    .eq("id", id)
    .select("id");
  if (error && isMissingColumnError(error)) {
    console.warn(
      "[updatePeriodization] preferences_text sin desplegar todavía, reintentando sin ella",
    );
    ({ data, error } = await supabase
      .from("periodizations")
      .update(baseUpdateRow)
      .eq("id", id)
      .select("id"));
  }

  if (error) {
    console.error("[updatePeriodization]", error);
    return { ok: false, error: "No hemos podido actualizar la periodización." };
  }

  if (!data || data.length === 0) {
    return {
      ok: false,
      error: "No hemos encontrado esa periodización (o no es tuya).",
    };
  }

  // -------------------------------------------------------------------------
  // Asignar la metodología DESPUÉS de crear el plan tiene que sembrar sus
  // objetivos de zona, igual que asignarla EN la creación.
  //
  // `createPeriodization` siembra `microcycle_zone_targets` en el mismo acto
  // (seedMicrocycleZoneTargets, arriba, gateado a `data.methodology_id`). Este
  // UPDATE escribía `methodology_id` y NO sembraba nada: el plan quedaba con la
  // cabecera diciendo "METODOLOGÍA Cejuela" y CERO filas de zona, y "Rellenar
  // foto" respondía «No hay objetivos de zona (%). La periodización necesita
  // una metodología con plantilla de zonas…» — mandándole a hacer lo que
  // acababa de hacer, sin salida salvo borrar el plan y rehacerlo (medido
  // 2026-09-21: mismo atleta/fechas/metodología, 44 filas creándolo CON
  // metodología vs. 0 asignándola después).
  //
  // La pieza ya estaba construida: `reseedPlanZoneTargets` hace exactamente lo
  // que hace la creación (misma banda de distancia vía selectPlanTargetEvent,
  // mismo ZoneEmphasisContext, misma seedMicrocycleZoneTargets) y además
  // preserva las filas `is_manual_override` del entrenador. Aquí solo se
  // cablea.
  //
  // SOLO cuando la metodología CAMBIA, y nunca hacia `null`:
  //   - Sin ese guardarraíl, cada "Guardar" del formulario (renombrar el plan,
  //     mover fechas…) borraría y volvería a sembrar el % de zona, llevándose
  //     por delante lo que dejó un recompute de diales posterior
  //     (recomputeZoneTargetsForDials — la re-siembra no lo preserva, ver su
  //     JSDoc). Cambiar DE metodología sí invalida ese recompute: su plantilla
  //     base es justo la que acaba de cambiar.
  //   - Hacia `null` no hay plantilla con la que sembrar; se dejan las filas
  //     donde están en vez de vaciar el plan.
  // -------------------------------------------------------------------------
  const nextMethodologyId = parsed.data.methodology_id;
  if (
    nextMethodologyId &&
    previousMethodologyId !== undefined &&
    nextMethodologyId !== previousMethodologyId
  ) {
    try {
      const reseed = await reseedPlanZoneTargets(supabase, id);
      if (!reseed.ok) {
        console.error("[updatePeriodization] reseedPlanZoneTargets", reseed.error);
        // `sin_mesociclos`/`sin_microciclos` = el plan todavía no tiene semanas:
        // no hay nada que sembrar y no hay avería que contar. Lo demás SÍ se
        // cuenta: el plan se guardó, pero la foto no va a poder repartir.
        if (reseed.reason !== "sin_mesociclos" && reseed.reason !== "sin_microciclos") {
          revalidatePath(`/periodization/${id}`, "page");
          revalidatePath("/periodization", "page");
          return {
            ok: true,
            warning:
              `La metodología quedó guardada, pero no hemos podido repartir el % por zona del plan: ${reseed.error ?? "error desconocido"}`,
          };
        }
      }
    } catch (err) {
      console.error("[updatePeriodization] reseedPlanZoneTargets threw", err);
      revalidatePath(`/periodization/${id}`, "page");
      revalidatePath("/periodization", "page");
      return {
        ok: true,
        warning:
          "La metodología quedó guardada, pero no hemos podido repartir el % por zona del plan. Vuelve a guardar la metodología para reintentarlo.",
      };
    }
  }

  revalidatePath(`/periodization/${id}`, "page");
  revalidatePath("/periodization", "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deletePeriodization
// ---------------------------------------------------------------------------

export async function deletePeriodization(id: string): Promise<ActionResult> {
  // Defensa en profundidad: sesión explícita (la RLS ya cubre ownership).
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();
  // `.select("id")`: filas realmente borradas. Vacío = id inexistente/ajeno →
  // NO redirigimos con un falso positivo; devolvemos un error claro.
  const { data, error } = await supabase
    .from("periodizations")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) {
    console.error("[deletePeriodization]", error);
    return { ok: false, error: "No hemos podido eliminar la periodización." };
  }
  if (!data || data.length === 0) {
    return {
      ok: false,
      error: "No hemos encontrado esa periodización (o no es tuya).",
    };
  }
  revalidatePath("/periodization", "page");
  redirect("/periodization");
}

// ---------------------------------------------------------------------------
// updateMesocycle
// ---------------------------------------------------------------------------

export async function updateMesocycle(
  id: string,
  payload: {
    phase_id: number;
    start_date: string;
    end_date: string;
    weekly_hours_target?: number | null;
  },
): Promise<ActionResult> {
  const parsed = mesocycleUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  // Defensa en profundidad: sesión explícita (la RLS ya cubre ownership vía
  // mesocycles→periodizations→athletes.coach_id).
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, error: "Sesión expirada. Vuelve a iniciar sesión." };
  }

  const supabase = await createClient();
  // `.select(...)` SIN `.single()`: si el id no existe o es ajeno (RLS lo
  // oculta) el UPDATE no toca ninguna fila. Con `.single()` eso llegaba como un
  // error genérico de PostgREST (PGRST116) confundible con un fallo real de BD;
  // comprobar `data.length` distingue "no encontrado" de "error de BD".
  const { data, error: fetchErr } = await supabase
    .from("mesocycles")
    .update({
      phase_id: parsed.data.phase_id,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    })
    .eq("id", id)
    .select("periodization_id");

  if (fetchErr) {
    console.error("[updateMesocycle]", fetchErr);
    return { ok: false, error: "No hemos podido actualizar el mesociclo." };
  }

  const meso = data?.[0];
  if (!meso) {
    return {
      ok: false,
      error: "No hemos encontrado ese mesociclo (o no es tuyo).",
    };
  }

  revalidatePath(`/periodization/${meso.periodization_id}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// updateMicrocycleTargetTss
// ---------------------------------------------------------------------------

/**
 * Coach edita el `target_tss` de un microciclo concreto. `targetTss=null`
 * limpia el target (la card se oculta en el lado atleta). RLS implícita:
 * el coach sólo puede tocar microciclos de periodizaciones de sus atletas
 * (chain: microcycles → mesocycles → periodizations.athlete_id ↔ coach_id).
 *
 * Revalida la página del atleta (donde se muestra el TSS target visible) y
 * la propia periodización (donde el coach edita).
 */
export async function updateMicrocycleTargetTss(
  microcycleId: string,
  targetTss: number | null,
): Promise<ActionResult> {
  const parsed = microcycleTargetTssSchema.safeParse(targetTss);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  // Update + recuperar athleteId vía join para revalidar la página del atleta.
  const { data, error } = await supabase
    .from("microcycles")
    .update({ target_tss: parsed.data })
    .eq("id", microcycleId)
    .select(
      `
      id,
      mesocycles!inner (
        periodization_id,
        periodizations!inner ( athlete_id )
      )
    `,
    )
    .single();

  if (error || !data) {
    console.error("[updateMicrocycleTargetTss]", error);
    return { ok: false, error: "No hemos podido actualizar el target TSS." };
  }

  const row = data as unknown as {
    mesocycles: {
      periodization_id: string;
      periodizations: { athlete_id: string };
    };
  };
  const periodizationId = row.mesocycles.periodization_id;
  const athleteId = row.mesocycles.periodizations.athlete_id;

  revalidatePath(`/periodization/${periodizationId}`, "page");
  revalidatePath(`/athletes/${athleteId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// assignWorkout
// ---------------------------------------------------------------------------

/**
 * Creates a workout_assignment. If the target microcycle doesn't cover the
 * requested date (edge case when the coach drops on a week without a microcycle
 * row), this falls back to finding the microcycle whose week contains the date.
 */
export async function assignWorkout(payload: {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time?: string | null;
  workout_id?: number | null;
  custom_description?: string | null;
}): Promise<ActionResult<{ id: string; periodization_id: string }>> {
  const parsed = assignmentCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  // Lookup the mesocycle to derive periodization_id for revalidation.
  const { data: micro, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, mesocycles ( periodization_id )")
    .eq("id", parsed.data.microcycle_id)
    .maybeSingle();

  if (microErr || !micro) {
    return { ok: false, error: "Microciclo no encontrado." };
  }

  const { data: created, error: insertErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: parsed.data.microcycle_id,
      scheduled_date: parsed.data.scheduled_date,
      scheduled_time: parsed.data.scheduled_time ?? null,
      workout_id: parsed.data.workout_id ?? null,
      custom_description: parsed.data.custom_description ?? null,
      // Autoría directa del coach (el calendario, a mano) — is_manual_override
      // protege esta fila de "Rellenar foto"/"Regenerar" (isEngineSeededAssignment,
      // assign-catalog-workouts.ts).
      is_manual_override: true,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[assignWorkout] insert", insertErr);
    return { ok: false, error: "No hemos podido asignar el entrenamiento." };
  }

  const meso = micro.mesocycles as unknown as {
    periodization_id: string;
  } | null;
  const periodizationId = meso?.periodization_id ?? "";

  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`, "page");
  }
  return {
    ok: true,
    data: { id: created.id, periodization_id: periodizationId },
  };
}

// ---------------------------------------------------------------------------
// assignSession — assigns a full workout_session to a day
// ---------------------------------------------------------------------------

export async function assignSession(payload: {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time?: string | null;
  session_id: string;
}): Promise<ActionResult<{ assignment_id: string; periodization_id: string }>> {
  const parsed = assignSessionSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  const { data: micro, error: microErr } = await supabase
    .from("microcycles")
    .select("id, mesocycle_id, week_start, mesocycles ( periodization_id )")
    .eq("id", parsed.data.microcycle_id)
    .maybeSingle();

  if (microErr || !micro) {
    return { ok: false, error: "Microciclo no encontrado." };
  }

  const { data: created, error: insertErr } = await supabase
    .from("workout_assignments")
    .insert({
      microcycle_id: parsed.data.microcycle_id,
      scheduled_date: parsed.data.scheduled_date,
      scheduled_time: parsed.data.scheduled_time ?? null,
      session_id: parsed.data.session_id,
      status: "planned",
      // Autoría directa del coach (sesión de biblioteca, a mano) — mismo
      // criterio que assignWorkout, ver ese comentario.
      is_manual_override: true,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[assignSession] insert", insertErr);
    return { ok: false, error: "No hemos podido asignar la sesión." };
  }

  const meso = micro.mesocycles as unknown as {
    periodization_id: string;
  } | null;
  const periodizationId = meso?.periodization_id ?? "";

  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`, "page");
  }
  return {
    ok: true,
    data: { assignment_id: created.id, periodization_id: periodizationId },
  };
}

// ---------------------------------------------------------------------------
// updateAssignment
// ---------------------------------------------------------------------------

export async function updateAssignment(
  id: string,
  payload: {
    status?: "planned" | "completed" | "skipped";
    athlete_feedback?: string | null;
    scheduled_time?: string | null;
    override_warmup_session_id?: string | null;
    override_cooldown_session_id?: string | null;
  },
): Promise<ActionResult> {
  const parsed = assignmentUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const supabase = await createClient();

  const updates: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.athlete_feedback !== undefined) {
    updates.athlete_feedback = parsed.data.athlete_feedback ?? null;
  }
  if (parsed.data.scheduled_time !== undefined) {
    updates.scheduled_time = parsed.data.scheduled_time ?? null;
  }
  if (parsed.data.override_warmup_session_id !== undefined) {
    updates.override_warmup_session_id =
      parsed.data.override_warmup_session_id ?? null;
  }
  if (parsed.data.override_cooldown_session_id !== undefined) {
    updates.override_cooldown_session_id =
      parsed.data.override_cooldown_session_id ?? null;
  }

  // Cambiar el calentamiento o la vuelta a la calma de una sesión que viene
  // del plan del grupo es un cambio individual (D3): se registra. Marcarla
  // hecha/saltada, el feedback o la hora no lo son.
  const tocaElEntreno =
    parsed.data.override_warmup_session_id !== undefined ||
    parsed.data.override_cooldown_session_id !== undefined;
  const delGrupo = tocaElEntreno ? await antesDeTocarFila(supabase, id) : null;

  const { data: updated, error } = await supabase
    .from("workout_assignments")
    .update(updates)
    .eq("id", id)
    .select(
      "microcycle_id, microcycles ( mesocycle_id, mesocycles ( periodization_id ) )",
    )
    .single();

  if (error || !updated) {
    console.error("[updateAssignment]", error);
    return { ok: false, error: "No hemos podido actualizar la asignación." };
  }
  await registrarCambioIndividual(supabase, delGrupo, "editar");

  // Best-effort revalidation via the periodization id (nested embed).
  const nested = updated as unknown as {
    microcycles: {
      mesocycles: { periodization_id: string } | null;
    } | null;
  };
  const pid = nested.microcycles?.mesocycles?.periodization_id;
  if (pid) revalidatePath(`/periodization/${pid}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deleteAssignment
// ---------------------------------------------------------------------------

export async function deleteAssignment(id: string): Promise<ActionResult> {
  const supabase = await createClient();

  const { data: existing, error: fetchErr } = await supabase
    .from("workout_assignments")
    .select("microcycle_id, microcycles ( mesocycles ( periodization_id ) )")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    console.error("[deleteAssignment] fetch", fetchErr);
  }
  // Borrar en un atleta una sesión del plan de su grupo deja una LÁPIDA (D3):
  // el grupo no se la vuelve a poner y se ve que la quitaste.
  const delGrupo = await antesDeTocarFila(supabase, id);

  const { error } = await supabase
    .from("workout_assignments")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteAssignment]", error);
    return { ok: false, error: "No hemos podido eliminar la asignación." };
  }
  await registrarCambioIndividual(supabase, delGrupo, "quitar");

  const nested = existing as unknown as {
    microcycles: { mesocycles: { periodization_id: string } | null } | null;
  } | null;
  const pid = nested?.microcycles?.mesocycles?.periodization_id;
  if (pid) revalidatePath(`/periodization/${pid}`, "page");

  return { ok: true };
}

// ---------------------------------------------------------------------------
// acceptGeneratedAssignment / rejectGeneratedAssignment — Obj6 completo
// ---------------------------------------------------------------------------
//
// La pestaña "Por validar" (components/periodization/validation-queue-panel.tsx,
// commit f435731 + fix P0 6c3e2a8) lista las asignaciones que
// lib/periodization/assign-catalog-workouts.ts GENERÓ adaptando la zona
// adyacente. Hasta ahora "Aceptar" quedaba deshabilitado: no existía columna
// donde persistir la decisión del coach. supabase/migrations/
// 20260718090000_workout_assignments_generated_status.sql añade
// `workout_assignments.generated_status` ('pending'|'accepted'|'rejected'|
// null) — estas dos actions son el UPDATE de esa columna.
//
// "Descartar" (deleteAssignment, arriba) sigue siendo un DELETE real y no
// cambia. `rejectGeneratedAssignment` es una alternativa MÁS SUAVE (marca en
// vez de borrar) que existe para el futuro; hoy NO está cableada en la UI
// (ver el informe de esta tarea) — solo `acceptGeneratedAssignment` lo está.

/** Copia local de la nota "columna no desplegada todavía" — texto exacto que ve el coach en el toast de error. */
const GENERATED_STATUS_UNAVAILABLE_MESSAGE =
  "Esta función estará disponible tras la próxima actualización.";

/**
 * UPDATE compartido por accept/reject: mismo shape de fila, mismo error
 * mapping, solo cambia el valor escrito. DEFENSIVO pre-deploy — si
 * `generated_status` no existe todavía en BD (42703 / "column ... does not
 * exist"), devuelve `{ok:false, code:"missing_column"}` en vez de un 500
 * crudo (patrón `isMissingColumnError` de lib/athletes/roster-queries.ts,
 * centralizado en lib/periodization/validation-queue.ts — ver ese módulo
 * para por qué es seguro importarlo desde aquí).
 */
async function setGeneratedStatus(
  id: string,
  status: "accepted" | "rejected",
): Promise<ActionResult> {
  const supabase = await createClient();

  const { data: updated, error } = await supabase
    .from("workout_assignments")
    .update({ generated_status: status })
    .eq("id", id)
    .select("microcycle_id, microcycles ( mesocycles ( periodization_id ) )")
    .single();

  if (error && isMissingColumnError(error)) {
    return {
      ok: false,
      error: GENERATED_STATUS_UNAVAILABLE_MESSAGE,
      code: "missing_column",
    };
  }

  if (error || !updated) {
    console.error(`[setGeneratedStatus:${status}]`, error);
    return {
      ok: false,
      error:
        status === "accepted"
          ? "No hemos podido aceptar el entreno generado."
          : "No hemos podido rechazar el entreno generado.",
    };
  }

  const nested = updated as unknown as {
    microcycles: { mesocycles: { periodization_id: string } | null } | null;
  };
  const pid = nested.microcycles?.mesocycles?.periodization_id;
  if (pid) revalidatePath(`/periodization/${pid}`, "page");

  return { ok: true };
}

/** El coach valida el contenido ADAPTADO tal cual está — lo saca de la cola de "Por validar" sin borrarlo. */
export async function acceptGeneratedAssignment(
  id: string,
): Promise<ActionResult> {
  return setGeneratedStatus(id, "accepted");
}

/**
 * Alternativa SUAVE a `deleteAssignment` para una asignación generada: marca
 * `generated_status='rejected'` en vez de borrar la fila. No expuesta en la
 * UI todavía (ver el informe de la tarea Obj6 completo) — el flujo real de
 * "descartar" sigue siendo deleteAssignment.
 */
export async function rejectGeneratedAssignment(
  id: string,
): Promise<ActionResult> {
  return setGeneratedStatus(id, "rejected");
}

// ---------------------------------------------------------------------------
// moveAssignment — drag-drop between days
// ---------------------------------------------------------------------------

/**
 * Moves an assignment to a new date. If the new date falls outside the current
 * microcycle's week, locates the appropriate microcycle in the same
 * periodization and updates both `microcycle_id` and `scheduled_date`.
 */
export async function moveAssignment(
  id: string,
  newDate: string,
): Promise<ActionResult> {
  const supabase = await createClient();

  const { data: existing, error: fetchErr } = await supabase
    .from("workout_assignments")
    .select(
      "id, microcycle_id, microcycles ( id, week_start, mesocycle_id, mesocycles ( periodization_id ) )",
    )
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return { ok: false, error: "Asignación no encontrada." };
  }

  const nested = existing as unknown as {
    id: string;
    microcycle_id: string;
    microcycles: {
      id: string;
      week_start: string;
      mesocycle_id: string;
      mesocycles: { periodization_id: string } | null;
    } | null;
  };

  const currentWeek = nested.microcycles?.week_start;
  const periodizationId = nested.microcycles?.mesocycles?.periodization_id;

  // Compute the ISO Monday for the new date.
  const newWeekIso = formatDate(getISOWeekStart(parseDate(newDate)));

  let targetMicrocycleId = nested.microcycle_id;

  if (newWeekIso !== currentWeek && periodizationId) {
    // Find any microcycle within this periodization whose week_start equals
    // newWeekIso. Walk via mesocycles → periodization_id filter.
    const { data: candidates, error: candErr } = await supabase
      .from("microcycles")
      .select("id, week_start, mesocycles!inner ( periodization_id )")
      .eq("week_start", newWeekIso)
      .eq("mesocycles.periodization_id", periodizationId)
      .limit(1);

    if (candErr) {
      console.error("[moveAssignment] candidates", candErr);
    }

    const candidate = candidates?.[0];
    if (candidate) {
      targetMicrocycleId = candidate.id;
    } else {
      return {
        ok: false,
        error: "Esa fecha está fuera de la periodización.",
      };
    }
  }

  // Mover de día una sesión del plan del grupo es un cambio individual (D3).
  const delGrupo = await antesDeTocarFila(supabase, id);

  const { error } = await supabase
    .from("workout_assignments")
    .update({
      scheduled_date: newDate,
      microcycle_id: targetMicrocycleId,
      // Arrastrar es un acto deliberado de curación del coach — antes esta
      // fila (si el motor la había sembrado) seguía siendo indistinguible de
      // una sin mover tras el UPDATE ("LÍMITE CONOCIDO", ver
      // assign-catalog-workouts.test.ts y el docblock de
      // isEngineSeededAssignment). Marcar is_manual_override=true aquí cierra
      // ese hueco: "Rellenar foto"/"Regenerar" ya no puede comerse una fila
      // que el coach acaba de mover a mano.
      is_manual_override: true,
    })
    .eq("id", id);

  if (error) {
    console.error("[moveAssignment] update", error);
    return { ok: false, error: "No hemos podido mover la asignación." };
  }
  await registrarCambioIndividual(supabase, delGrupo, "mover");

  if (periodizationId)
    revalidatePath(`/periodization/${periodizationId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Duplicar semana — a UNA o VARIAS semanas seguidas
// ---------------------------------------------------------------------------
//
// Acciones finas: la lógica (guardas, semanas del entrenador, progresión
// por bloque, fuerza) vive en lib/periodization/duplicar-semanas.ts. RLS ya
// restringe qué microciclos puede leer/escribir el entrenador; que origen y
// destinos sean del MISMO plan lo comprueba el núcleo.

/**
 * Pega los entrenos de `sourceMicrocycleId` en `targets` (un id o una lista de
 * semanas seguidas). `opts.replace` borra antes lo planificado del destino,
 * pero NUNCA lo del entrenador salvo `opts.reemplazarLoMio` (la pantalla lo
 * envía solo tras confirmarlo); sus semanas se saltan y se devuelven en
 * `semanas` con `estado: "saltada_tuya"`. `opts.progresar` sube un peldaño de
 * SU orden por semana de carga desde la semana origen, reiniciando en cada
 * bloque nuevo; `opts.elecciones` son los peldaños que eligió él en el resumen.
 */
export async function duplicateMicrocycleAssignments(
  sourceMicrocycleId: string,
  targets: string | readonly string[],
  opts?: {
    replace?: boolean;
    progresar?: boolean;
    reemplazarLoMio?: boolean;
    elecciones?: readonly EleccionDeSesion[];
  },
): Promise<ActionResult<Omit<ResultadoDuplicado, "periodizationId"> & { loteId: string | null }>> {
  const supabase = await createClient();
  const pegar = () => duplicarSemanas(supabase, sourceMicrocycleId, targets, opts ?? {});
  // DESHACER (lotes-deshacer.ts): se registra lo que crea y lo que borra.
  const plan = await planDeLaSemana(supabase, sourceMicrocycleId);
  const { resultado: r, loteId } = plan
    ? await conLote(supabase, { periodizationId: plan, tipo: "duplicar" }, pegar)
    : { resultado: await pegar(), loteId: null };
  if (!r.ok) {
    if (plan) revalidatePath(`/periodization/${plan}`, "page");
    return { ok: false, error: r.error };
  }
  const { periodizationId, ...data } = r.data;
  revalidatePath(`/periodization/${periodizationId}`, "page");
  return { ok: true, data: { ...data, loteId } };
}

/**
 * Qué pasaría al duplicar, semana a semana: cuáles se saltarían (vividas o
 * con entrenos tuyos), qué se borraría con «Reemplazar» y, con `progresar`,
 * qué peldaño le toca a cada entreno (con sus `elecciones`) y de qué peldaños
 * suyos se puede elegir otro. **No escribe nada.**
 */
export async function previewDuplicateWeeks(
  sourceMicrocycleId: string,
  targets: string | readonly string[],
  opts?: { progresar?: boolean; elecciones?: readonly EleccionDeSesion[] },
): Promise<ActionResult<{ semanas: PrevisualizacionSemana[]; escaleras: EscalerasParaElegir }>> {
  const supabase = await createClient();
  const r = await previsualizarDuplicado(supabase, sourceMicrocycleId, targets, opts ?? {});
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, data: r.data };
}
