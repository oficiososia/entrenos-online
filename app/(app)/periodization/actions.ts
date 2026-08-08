"use server";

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
} from "@/lib/schemas";
import {
  addDays,
  enumerateWeekStarts,
  formatDate,
  getISOWeekStart,
  parseDate,
} from "@/lib/periodization/utils";
import { seedMicrocycleZoneTargets, type ZoneEmphasisContext } from "@/lib/methodologies/seed-zone-targets";
import { distanceToBand, type DistanceBand } from "@/lib/periodization/zone-emphasis";
import { selectPlanTargetEvent } from "@/lib/periodization/resolve-target-event";
import type { BlockMode } from "@/lib/periodization/block-modes";
import {
  computeGapNormalizado,
  type Discipline,
  type Modality,
  type EventDistance,
} from "@/lib/periodization/discipline-volume";
import {
  resolveDeclaredLimiter,
  resolveDisciplineLevels,
  resolveModality,
} from "@/lib/periodization/seed-plan-volume-core";
import { proposeBlockObjectives } from "@/lib/periodization/propose-block-objectives";
import { isMissingColumnError, isMissingRelationError } from "@/lib/periodization/validation-queue";
import {
  disciplinesForModality,
  seedDayPreferencesFromCoachPattern,
} from "@/lib/periodization/coach-week-pattern";
import {
  buildDuplicatedAssignmentRows,
  type CopyableAssignmentFields,
  type DuplicatedAssignmentRow,
} from "@/lib/periodization/duplicate-week";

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
    };

function firstZodMessage(err: { issues: { message: string }[] }): string {
  return err.issues[0]?.message ?? "Datos del formulario no válidos.";
}

// ---------------------------------------------------------------------------
// createPeriodization
// ---------------------------------------------------------------------------

interface CreatePayload {
  athlete_id: string;
  name: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  methodology_id?: string | null;
  mesocycles: Array<{
    phase_code: string;
    start_date: string;
    end_date: string;
    notes: string | null;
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


export async function createPeriodization(
  payload: CreatePayload,
): Promise<ActionResult<{ id: string }>> {
  const parsed = periodizationCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }
  const data = parsed.data;

  if (data.start_date > data.end_date) {
    return { ok: false, error: "La fecha final debe ser posterior al inicio." };
  }

  const supabase = await createClient();

  // Map phase codes → ids
  const { data: phases, error: phasesErr } = await supabase
    .from("training_phases")
    .select("id, code");
  if (phasesErr || !phases) {
    return { ok: false, error: "No se pudo cargar el catálogo de fases." };
  }
  const phaseIdByCode = new Map<string, number>();
  for (const p of phases) phaseIdByCode.set(p.code, p.id);

  // Insert periodization
  const { data: created, error: insertErr } = await supabase
    .from("periodizations")
    .insert({
      athlete_id: data.athlete_id,
      name: data.name,
      start_date: data.start_date,
      end_date: data.end_date,
      notes: data.notes ?? null,
      methodology_id: data.methodology_id ?? null,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[createPeriodization] insert", insertErr);
    return {
      ok: false,
      error: "No hemos podido crear la periodización.",
    };
  }

  // -------------------------------------------------------------------------
  // Contexto del atleta para (a) la PROPUESTA de objetivos de bloque — el
  // copiloto propone modo + limitador + intención por disciplina al crear,
  // determinista y sin IA — y (b) el sesgo de zona del seed. Se resuelve UNA
  // vez. NO-FATAL: ante cualquier fallo cae a valores neutros/seguros y la
  // creación del plan sigue igual (nunca bloquea crear por no poder proponer).
  // -------------------------------------------------------------------------
  let planDistanceBand: DistanceBand = "all";
  let declaredLimiter: Discipline | "none" = "none";
  let disciplineLevels: Partial<Record<Discipline, number>> = {};
  let planModality: Modality = "triathlon";
  let includesGym = false;
  try {
    // -----------------------------------------------------------------------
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
    // -----------------------------------------------------------------------
    const draftDistance = data.event_distance ?? null;
    const draftSport = data.event_sport ?? null;
    if (draftDistance || draftSport) {
      planDistanceBand = distanceToBand(draftDistance);
      planModality = resolveModality(
        draftSport,
        (draftDistance ?? "custom") as EventDistance,
      );
    } else {
      const { data: evRows } = await supabase
        .from("athlete_goal_events")
        .select("distance, periodization_id, sport, event_date")
        .eq("athlete_id", data.athlete_id);
      const evs = (evRows ?? []) as Array<{
        distance: string | null;
        periodization_id: string | null;
        sport: string | null;
        event_date: string | null;
      }>;
      const linked = selectPlanTargetEvent(evs, created.id, data.start_date, data.end_date);
      planDistanceBand = distanceToBand(linked?.distance ?? null);
      planModality = resolveModality(linked?.sport, (linked?.distance ?? "custom") as EventDistance);
    }
    declaredLimiter = await resolveDeclaredLimiter(supabase, data.athlete_id);
    disciplineLevels = await resolveDisciplineLevels(supabase, data.athlete_id);
    const { data: athRow } = await supabase
      .from("athletes")
      .select("includes_gym")
      .eq("id", data.athlete_id)
      .maybeSingle();
    includesGym = (athRow as { includes_gym: boolean | null } | null)?.includes_gym ?? false;
  } catch (err) {
    console.error("[createPeriodization] resolve block-objective context (non-fatal)", err);
  }

  // Propuesta del copiloto por bloque (idempotente: al crear todo está vacío, así
  // que se propone todo; nunca pisaría un valor ya fijado). Cada mesociclo se
  // identifica por su índice, que coincide con order_index más abajo.
  const proposals = proposeBlockObjectives(
    data.mesocycles.map((m, idx) => ({ key: idx, phaseCode: m.phase_code })),
    {
      distanceBand: planDistanceBand,
      modality: planModality,
      declaredLimiter,
      includesGym,
    },
  );
  const proposalByIndex = new Map(proposals.map((p) => [p.key, p]));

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
      notes: m.notes ?? null,
      weekly_hours_target: m.weekly_hours_target ?? null,
      // El copiloto PROPONE el modo (por fase) y el limitador (el declarado del
      // atleta) ya puestos, para que la pantalla de objetivos salga rellena y el
      // coach revise en vez de partir de 4 tarjetas en blanco. No es un candado:
      // el coach los cambia y su valor manda (el seed y el recompute los leen de
      // BD). Ambas columnas son de 20260714130000_mesocycle_block_mode.sql — la
      // MISMA que el .select() de más abajo ya asume aplicada.
      coach_block_mode: proposal?.mode ?? null,
      coach_limiter_discipline: proposal?.limiter ?? null,
    };
  });

  const validRows = mesoRows.filter((r): r is NonNullable<typeof r> => r !== null);
  if (validRows.length === 0) {
    return { ok: false, error: "Fases no válidas en los mesociclos." };
  }

  const { data: insertedMesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .insert(validRows)
    .select("id, start_date, end_date, order_index, coach_block_mode");

  if (mesoErr || !insertedMesos) {
    console.error("[createPeriodization] mesocycles", mesoErr);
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
    intensity_target: string | null;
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
    mesoIdToBlockMode.set(m.id, (m.coach_block_mode ?? null) as BlockMode | null);
    const weeks = enumerateWeekStarts(parseDate(m.start_date), parseDate(m.end_date));
    for (const w of weeks) {
      microRows.push({
        mesocycle_id: m.id,
        week_start: formatDate(w),
        intensity_target: null,
      });
    }
  }

  let insertedMicroIds: Array<{ id: string; mesocycle_id: string }> = [];
  if (microRows.length > 0) {
    const { data: insertedMicros, error: microErr } = await supabase
      .from("microcycles")
      .insert(microRows)
      .select("id, mesocycle_id");
    if (microErr) {
      console.error("[createPeriodization] microcycles", microErr);
      // Rollback: borrar la periodizacion arrastra por FK ON DELETE CASCADE
      // los mesocycles (mesocycles.periodization_id) y a su vez los
      // microcycles (microcycles.mesocycle_id). Evita dejar mesos y la
      // periodizacion huerfanos sin microciclos.
      await supabase.from("periodizations").delete().eq("id", created.id);
      return {
        ok: false,
        error: "No hemos podido crear los microciclos.",
      };
    } else {
      insertedMicroIds = (insertedMicros ?? []) as Array<{
        id: string;
        mesocycle_id: string;
      }>;
    }
  }

  // -------------------------------------------------------------------------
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
  // -------------------------------------------------------------------------
  // Aviso que se DEVUELVE al coach si la propuesta de objetivos no pudo
  // sembrarse. DECISIÓN (F5): warning, NO rollback. El plan (periodización +
  // mesos + microciclos) ya está creado y es plenamente usable; revertirlo por
  // un paso best-effort dejaría al coach sin plan por un fallo secundario. Pero
  // hasta ahora el fallo se TRAGABA en silencio (solo console.error) → el coach
  // veía objetivos vacíos creyendo que fue bien. Ahora se le reporta para que
  // sepa que debe fijar la intención a mano.
  let intentWarning: string | undefined;
  if (insertedMesos.length > 0) {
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
    if (intentRows.length > 0) {
      const { error: intentErr } = await supabase
        .from("mesocycle_discipline_intent")
        .insert(intentRows);
      if (intentErr && !isMissingRelationError(intentErr)) {
        // No-fatal: el plan ya está creado y es usable; el coach puede fijar la
        // intención a mano. Se registra Y se reporta al coach (warning en el
        // resultado) en vez de tragarse el fallo. Tabla sin desplegar todavía
        // (42P01, isMissingRelationError) NO es un aviso: es el fallback
        // defensivo pre-deploy, esperado y silencioso.
        console.error("[createPeriodization] propose discipline intents (non-fatal)", intentErr);
        intentWarning =
          "El plan se creó, pero no pudimos proponer los objetivos por bloque. Revísalos y complétalos a mano.";
      }
    }
  }

  // -------------------------------------------------------------------------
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
  // -------------------------------------------------------------------------
  try {
    await seedDayPreferencesFromCoachPattern(supabase, {
      periodizationId: created.id,
      planDisciplines: disciplinesForModality(planModality),
    });
  } catch (err) {
    console.warn("[createPeriodization] seed semana tipo del coach (non-fatal)", err);
  }

  // -------------------------------------------------------------------------
  // Auto-seed microcycle_zone_targets if a methodology was chosen.
  // Extracted to seedMicrocycleZoneTargets so the deterministic integration
  // harness (scripts/eval/integration.ts) exercises the EXACT same code path.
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
    const { gapNormalizado } = computeGapNormalizado(declaredLimiter, disciplineLevels);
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
      console.error("[createPeriodization] seedMicrocycleZoneTargets", seed.error);
      // Non-fatal — don't roll back; the periodization is still usable.
    }
  }

  revalidatePath("/periodization", "page");
  revalidatePath(`/athletes/${data.athlete_id}`, "page");
  return { ok: true, data: { id: created.id }, ...(intentWarning ? { warning: intentWarning } : {}) };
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
  // `.select("id")`: filas realmente actualizadas. Vacío = id inexistente/ajeno
  // (RLS lo oculta) → error claro en vez de un `{ok:true}` que hace que la UI se
  // comporte como si hubiera guardado.
  const { data, error } = await supabase
    .from("periodizations")
    .update({
      name: parsed.data.name,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      notes: parsed.data.notes ?? null,
      methodology_id: parsed.data.methodology_id ?? null,
    })
    .eq("id", id)
    .select("id");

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

  revalidatePath(`/periodization/${id}`, "page");
  revalidatePath("/periodization", "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deletePeriodization
// ---------------------------------------------------------------------------

export async function deletePeriodization(
  id: string,
): Promise<ActionResult> {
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
    notes: string | null;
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
      notes: parsed.data.notes ?? null,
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
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[assignWorkout] insert", insertErr);
    return { ok: false, error: "No hemos podido asignar el entrenamiento." };
  }

  const meso = micro.mesocycles as unknown as
    | { periodization_id: string }
    | null;
  const periodizationId = meso?.periodization_id ?? "";

  if (periodizationId) {
    revalidatePath(`/periodization/${periodizationId}`, "page");
  }
  return { ok: true, data: { id: created.id, periodization_id: periodizationId } };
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
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[assignSession] insert", insertErr);
    return { ok: false, error: "No hemos podido asignar la sesión." };
  }

  const meso = micro.mesocycles as unknown as
    | { periodization_id: string }
    | null;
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
    updates.override_warmup_session_id = parsed.data.override_warmup_session_id ?? null;
  }
  if (parsed.data.override_cooldown_session_id !== undefined) {
    updates.override_cooldown_session_id = parsed.data.override_cooldown_session_id ?? null;
  }

  const { data: updated, error } = await supabase
    .from("workout_assignments")
    .update(updates)
    .eq("id", id)
    .select("microcycle_id, microcycles ( mesocycle_id, mesocycles ( periodization_id ) )")
    .single();

  if (error || !updated) {
    console.error("[updateAssignment]", error);
    return { ok: false, error: "No hemos podido actualizar la asignación." };
  }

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

  const { error } = await supabase
    .from("workout_assignments")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteAssignment]", error);
    return { ok: false, error: "No hemos podido eliminar la asignación." };
  }

  const nested = existing as unknown as
    | { microcycles: { mesocycles: { periodization_id: string } | null } | null }
    | null;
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
export async function acceptGeneratedAssignment(id: string): Promise<ActionResult> {
  return setGeneratedStatus(id, "accepted");
}

/**
 * Alternativa SUAVE a `deleteAssignment` para una asignación generada: marca
 * `generated_status='rejected'` en vez de borrar la fila. No expuesta en la
 * UI todavía (ver el informe de la tarea Obj6 completo) — el flujo real de
 * "descartar" sigue siendo deleteAssignment.
 */
export async function rejectGeneratedAssignment(id: string): Promise<ActionResult> {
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
      .select(
        "id, week_start, mesocycles!inner ( periodization_id )",
      )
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

  const { error } = await supabase
    .from("workout_assignments")
    .update({
      scheduled_date: newDate,
      microcycle_id: targetMicrocycleId,
    })
    .eq("id", id);

  if (error) {
    console.error("[moveAssignment] update", error);
    return { ok: false, error: "No hemos podido mover la asignación." };
  }

  if (periodizationId) revalidatePath(`/periodization/${periodizationId}`, "page");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// duplicateMicrocycleAssignments — Fase 1 autoría directa: duplicar semana
// ---------------------------------------------------------------------------
//
// docs/specs/autoria-directa-entrenador/diagnostico.md: en planes de 12-24
// semanas, repetir el patrón de carga de una semana (misma semana de base
// varias veces, repetir un taper que ya funcionó…) era, hasta ahora, recrear
// cada asignación a mano día a día — nada permitía duplicar. Copia las
// `workout_assignments` de la semana ORIGEN a la semana DESTINO del MISMO
// plan, mapeando por DÍA DE SEMANA (lib/periodization/duplicate-week.ts —
// lunes→lunes, martes→martes…, con gracia en los bordes).
//
// Ownership/pertenencia: mismo patrón que moveAssignment (arriba) — RLS ya
// restringe qué microciclos puede LEER/ESCRIBIR el coach autenticado
// (microcycles → mesocycles → periodizations.athlete_id); aquí, ADEMÁS,
// comprobamos explícitamente que origen y destino resuelven los DOS (si RLS
// oculta uno, `.in()` devuelve menos de 2 filas) y que caen en la MISMA
// periodización — eso RLS no lo cubre (dos periodizaciones del mismo coach
// son ambas "suyas", pero duplicar de una a otra no tiene sentido de
// producto y mezclaría metodologías/mesociclos distintos).
//
// `generated_status` (columna defensiva, ver isMissingColumnError arriba):
// cada fila duplicada se escribe con `generated_status: null` — una copia
// hecha por el coach es autoría propia, nunca "pendiente de validar". A
// diferencia de accept/rejectGeneratedAssignment (que SÍ dependen de esa
// columna y fallan duro si no existe), aquí el fallback NUNCA bloquea la
// duplicación: si el INSERT rechaza la columna (42703, migración sin
// desplegar todavía), se reintenta sin ese campo — mismo patrón que
// lib/periodization/assign-catalog-workouts.ts:toInsertRow. El resultado que
// ve el coach es idéntico en ambos casos (N entrenos copiados).

/**
 * Duplica las asignaciones PLANIFICADAS de `sourceMicrocycleId` a
 * `targetMicrocycleId`, mapeando por día de semana. Qué SÍ se copia: el
 * workout/sesión referida, `custom_description`, los overrides de
 * warmup/cooldown y la hora (`scheduled_time`) — lo que define el entreno.
 * Qué NO se copia: `status` (la copia nace siempre "planned"),
 * `athlete_feedback` (dato de ejecución del atleta en la semana ORIGEN, no
 * del entreno) y `generated_status` (ver nota arriba — siempre null en la
 * copia).
 *
 * `opts.replace`:
 *  - `false` (default) — añade las copias sin tocar lo que ya hubiera en el
 *    destino.
 *  - `true` — borra ANTES las asignaciones **planificadas** del destino
 *    (mismo criterio "idempotente" que assignCatalogWorkouts: nunca se
 *    borran `completed`/`skipped` — si el atleta ya entrenó esa semana, un
 *    "reemplazar" del coach no debe destruir ese historial real).
 */
export async function duplicateMicrocycleAssignments(
  sourceMicrocycleId: string,
  targetMicrocycleId: string,
  opts?: { replace?: boolean },
): Promise<ActionResult<{ copied: number }>> {
  if (sourceMicrocycleId === targetMicrocycleId) {
    return {
      ok: false,
      error: "Elige una semana destino distinta de la semana origen.",
    };
  }

  const supabase = await createClient();

  type MicroLookupRow = {
    id: string;
    week_start: string;
    mesocycles: { periodization_id: string } | null;
  };

  const { data: microRows, error: microErr } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycles ( periodization_id )")
    .in("id", [sourceMicrocycleId, targetMicrocycleId]);

  if (microErr) {
    console.error("[duplicateMicrocycleAssignments] fetch microcycles", microErr);
    return { ok: false, error: "No hemos podido leer las semanas." };
  }

  const rows = (microRows ?? []) as unknown as MicroLookupRow[];
  const source = rows.find((r) => r.id === sourceMicrocycleId);
  const target = rows.find((r) => r.id === targetMicrocycleId);

  if (!source || !target) {
    return { ok: false, error: "Semana origen o destino no encontrada." };
  }

  const sourcePeriodizationId = source.mesocycles?.periodization_id ?? null;
  const targetPeriodizationId = target.mesocycles?.periodization_id ?? null;
  if (
    !sourcePeriodizationId ||
    !targetPeriodizationId ||
    sourcePeriodizationId !== targetPeriodizationId
  ) {
    return {
      ok: false,
      error: "Origen y destino deben pertenecer a la misma periodización.",
    };
  }
  const periodizationId = sourcePeriodizationId;

  const { data: sourceAssignments, error: fetchErr } = await supabase
    .from("workout_assignments")
    .select(
      "scheduled_date, scheduled_time, workout_id, session_id, custom_description, override_warmup_session_id, override_cooldown_session_id",
    )
    .eq("microcycle_id", sourceMicrocycleId);

  if (fetchErr) {
    console.error("[duplicateMicrocycleAssignments] fetch source assignments", fetchErr);
    return {
      ok: false,
      error: "No hemos podido leer los entrenos de la semana origen.",
    };
  }

  const rowsToInsert = buildDuplicatedAssignmentRows({
    sourceWeekStart: source.week_start,
    targetWeekStart: target.week_start,
    targetMicrocycleId,
    assignments: (sourceAssignments ?? []) as CopyableAssignmentFields[],
  });

  if (opts?.replace) {
    const { error: delErr } = await supabase
      .from("workout_assignments")
      .delete()
      .eq("microcycle_id", targetMicrocycleId)
      .eq("status", "planned");
    if (delErr) {
      console.error("[duplicateMicrocycleAssignments] delete target", delErr);
      return {
        ok: false,
        error: "No hemos podido reemplazar los entrenos existentes del destino.",
      };
    }
  }

  if (rowsToInsert.length === 0) {
    revalidatePath(`/periodization/${periodizationId}`, "page");
    return { ok: true, data: { copied: 0 } };
  }

  /** Igual que assign-catalog-workouts.ts:toInsertRow — omite `generated_status` del todo tras detectar 42703. */
  function toInsertRow(row: DuplicatedAssignmentRow, includeGeneratedStatus: boolean) {
    return includeGeneratedStatus ? { ...row, generated_status: null } : row;
  }

  const firstAttempt = await supabase
    .from("workout_assignments")
    .insert(rowsToInsert.map((r) => toInsertRow(r, true)));
  let insertErr = firstAttempt.error;

  if (insertErr && isMissingColumnError(insertErr)) {
    console.warn(
      "[duplicateMicrocycleAssignments] columna workout_assignments.generated_status no existe todavía (migración sin aplicar) — reintentando el insert sin ese campo",
    );
    const retryAttempt = await supabase
      .from("workout_assignments")
      .insert(rowsToInsert.map((r) => toInsertRow(r, false)));
    insertErr = retryAttempt.error;
  }

  if (insertErr) {
    console.error("[duplicateMicrocycleAssignments] insert", insertErr);
    return { ok: false, error: "No hemos podido duplicar los entrenos." };
  }

  revalidatePath(`/periodization/${periodizationId}`, "page");
  return { ok: true, data: { copied: rowsToInsert.length } };
}
