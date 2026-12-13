/**
 * POST /api/ai/generate-week-v2: genera los entrenos de un microciclo (`microcycle_id`)
 * planificando la estructura de la semana, seleccionando entrenos del catálogo y
 * pidiendo a la IA los que faltan; guarda el resultado como propuestas en
 * `ai_workout_proposals` para revisarlas. Con límite de ritmo por usuario.
 * Cada sesión que escribe la IA pasa la ley dura (`violacionesDeBloques`,
 * `lib/workouts/ley-dura-de-la-propuesta.ts`): un reintento con sus
 * violaciones y, si sigue sin cumplirla, no se guarda y va a `fallos`.
 *
 * Sigue en uso: lo llama por fetch generate-meso-weeks-button.tsx (montado en
 * periodization-timeline.tsx), vía `requestGenerateWeek`
 * (generate-week-button.tsx). El botón por semana se retiró el 12-oct-2026.
 * Test colocado: route.test.ts.
 */

import "server-only";

import { z } from "zod";

import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";

import { modelFor } from "@/lib/ai/model-config";
import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { respuestaSiCuotaAgotada } from "@/lib/ai/cuota";
import {
  fetchMethodologyAiContextByPeriodizationId,
} from "@/lib/ai/methodology-context";
import { searchKnowledge } from "@/lib/knowledge/search";
import { fetchMicrocycleZoneTargets } from "@/lib/methodologies/queries";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import { motorPhaseFromTrainingPhaseCode } from "@/lib/periodization/phase-map";
import { isDeloadWeekType } from "@/lib/periodization/assign-catalog-workouts";
import { logEvent } from "@/lib/logger";
import { registrarError } from "@/lib/errores-registro";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { checkRateLimit } from "@/lib/rate-limit";
import { addDaysISO } from "@/lib/ai/generate-week-utils";
import { violacionesDeBloques } from "@/lib/workouts/ley-dura-de-la-propuesta";
import { availableDaysOrAssumed, fallbackWeeklyHours } from "@/lib/periodization/discipline-volume";
import { diasDelAtleta, horasDelBloque } from "@/lib/periodization/horas-del-bloque";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import {
  planWeekStructure,
} from "@/lib/ai/week-planner";
import type { WeekPlanInput, SlotProposal, MethodologyCode, ZoneCode, DisciplineCode } from "@/lib/ai/week-planner";
import { zonasParaPrompt } from "@/lib/zones";
import {
  selectWorkoutsForMicrocycle,
} from "@/lib/planning/workout-selector";

/* -------------------------------------------------------------------------- */
/* Input schema                                                                 */
/* -------------------------------------------------------------------------- */

const InputSchema = z.object({
  microcycle_id: z.string().uuid(),
});

/* -------------------------------------------------------------------------- */
/* AI schema for new workout generation                                        */
/* -------------------------------------------------------------------------- */

const VALID_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;
const VALID_DISCIPLINES = ["natacion", "ciclismo", "carrera"] as const;
const VALID_OBJECTIVES = [
  "mantenimiento",
  "desarrollo_activar",
  "desarrollo_habilidad",
  "desarrollo_progresion",
  "desarrollo_generico",
] as const;

const NewWorkoutSchema = z.object({
  name: z.string(),
  description: z.string(),
  structure: z.object({
    blocks: z
      .array(
        z.object({
          duration_s: z.number().int().positive(),
          zone_code: z.enum(VALID_ZONES),
          discipline_code: z.enum(VALID_DISCIPLINES),
          notes: z.string().nullable(),
        }),
      )
      .min(1),
  }),
  meta: z.object({
    discipline_code: z.enum(VALID_DISCIPLINES),
    primary_zone: z.enum(VALID_ZONES),
    level_n: z.number().int().min(1).max(10),
    objective_code: z.enum(VALID_OBJECTIVES),
    tags: z.array(z.string()),
    total_duration_s: z.number().int().positive(),
  }),
  rationale: z.string(),
});

type NewWorkoutAI = z.infer<typeof NewWorkoutSchema>;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                      */
/* -------------------------------------------------------------------------- */

/** Map a slot's primary_zone to a valid generation zone.
 * All 8 zones of the app (Cejuela, `ZONAS_POR_DEPORTE` in lib/zones.ts) are supported.
 * Z1 (recovery) and Z2 (aerobic endurance) are kept as-is so that
 * polarized methodologies do not accidentally generate Z3 (tempo) workouts
 * for recovery/endurance slots.
 */
function toCatalogZone(zone: ZoneCode | null): (typeof VALID_ZONES)[number] {
  if (!zone) return "Z3";
  if (["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(zone)) {
    return zone as (typeof VALID_ZONES)[number];
  }
  return "Z3";
}

/** Map a slot's discipline to a valid catalog discipline */
function toCatalogDiscipline(
  disc: DisciplineCode | null,
): (typeof VALID_DISCIPLINES)[number] {
  if (!disc) return "carrera";
  return disc as (typeof VALID_DISCIPLINES)[number];
}

/**
 * Traduce la disciplina del catálogo (español) al código de deporte del RAG
 * (inglés, ver knowledge_documents.sport_code). Ancla la búsqueda al deporte
 * del slot para que NUNCA se mezcle doctrina de otro deporte. undefined =
 * búsqueda transversal (sin disciplina conocida).
 */
function sportCodeForCatalogDiscipline(
  disc: (typeof VALID_DISCIPLINES)[number],
): string | undefined {
  switch (disc) {
    case "natacion":
      return "swimming";
    case "ciclismo":
      return "cycling";
    case "carrera":
      return "running";
    default:
      return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/* POST /api/ai/generate-week-v2                                               */
/* -------------------------------------------------------------------------- */

// Rate-limit por usuario+ruta. Estas rutas de IA son CARAS (LLM por slot); un
// tope más bajo que el chat (10/min vs 20/min) frena bucles/abusos accidentales.
// NOTA: `lib/rate-limit.ts` es SOLO-MEMORIA del proceso — en multi-instancia
// (Fluid Compute con varios warm starts) cada instancia tiene su propia
// ventana, así que el tope efectivo se multiplica por el nº de instancias. Para
// v1 (un entrenador, volumen bajo) es suficiente; migrar a un store compartido
// (Vercel KV / Upstash) si se llega a multiusuario real — el hook queda aquí
// listo: basta cambiar la implementación de checkRateLimit.
const AI_RATE_MAX = 10;
const AI_RATE_WINDOW_MS = 60_000;

export async function POST(req: Request) {
  const startedAt = Date.now();
  // Solo entrenadores (auditoría oct-2026, A3): 403 a una cuenta de atleta.
  const puerta = await coachDeLaRuta({ sinSesion: "login" });
  if (puerta.respuesta) return puerta.respuesta;
  const user = puerta.user;

  const rl = checkRateLimit(
    `${user.id}:generate-week-v2`,
    AI_RATE_MAX,
    AI_RATE_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 1000) / 1000));
    return Response.json(
      { error: "rate_limited", message: "Demasiadas generaciones seguidas. Prueba en un momento." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  // Cuota PERSISTENTE por entrenador, leída de `ai_usage` (auditoría 13-dic, M1).
  const cuotaAgotada = await respuestaSiCuotaAgotada(await createClient(), user.id);
  if (cuotaAgotada) return cuotaAgotada;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      {
        error: "json_invalido",
        message:
          "La petición ha llegado mal formada. Esto es cosa nuestra, no tuya: " +
          "refresca la página y vuelve a intentarlo; si sigue igual, avísanos.",
      },
      { status: 400 },
    );
  }

  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        error: "validation_error",
        // El único campo es el id de la semana, y lo pone la pantalla, no él:
        // si no cuadra, es un fallo nuestro. `issues` sigue viajando para
        // diagnosticar, pero el cliente pinta `message` — antes no había
        // `message` y el toast caía en «Error al generar la semana.»
        message:
          "La pantalla ha pedido una semana que no se entiende. Esto es cosa nuestra: " +
          "refresca la página y vuelve a intentarlo; si sigue igual, avísanos.",
        issues: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const { microcycle_id } = parsed.data;
  const supabase = await createClient();

  /* ── Stage 0: auth/ownership identical to v1 ───────────────────────────── */

  const { data: microcycle, error: microErr } = await supabase
    .from("microcycles")
    .select(
      `
      id, week_start, target_tss, microcycle_type,
      mesocycles!inner (
        id, phase_id, weekly_hours_target,
        training_phases ( code, name ),
        periodizations!inner (
          id, name, athlete_id, methodology_id, preferences_text,
          athletes!inner (
            id, first_name, last_name, weekly_hours_target, coach_id,
            available_days,
            athlete_discipline_levels (
              discipline_id, level_id,
              disciplines ( code ),
              athlete_levels ( n )
            )
          )
        )
      )
    `,
    )
    .eq("id", microcycle_id)
    .single();

  if (microErr || !microcycle) {
    return Response.json(
      {
        error: "no_existe",
        message:
          "Esa semana ya no está: o se ha borrado, o ha cambiado de sitio desde que " +
          "abriste esta pantalla. Refresca la página y vuelve a intentarlo.",
      },
      { status: 404 },
    );
  }

  type MesoCtx = {
    id: string;
    phase_id: number;
    /** Horas del BLOQUE; NULL = hereda las de la ficha (`horasDelBloque`). */
    weekly_hours_target: number | null;
    training_phases: { code: string; name: string } | null;
    periodizations: {
      id: string;
      name: string;
      athlete_id: string;
      methodology_id: string | null;
      /**
       * Preferencias/restricciones que el coach escribió para ESTE plan
       * (`periodizations.preferences_text`, migración 20260809125251). La
       * pantalla las rotula "guían a la IA" y las separa de `notes` ("la IA no
       * las usa"): esta ruta es donde esa promesa se cumple — viajan al prompt
       * de cada sesión que el modelo escribe.
       */
      preferences_text: string | null;
      athletes: {
        id: string;
        first_name: string;
        last_name: string;
        weekly_hours_target: number | null;
        coach_id: string;
        // NULL = días no declarados (columna anulable desde 20260815140000).
        // El tipo decía `number[]` y mentía: un cast de PostgREST es opaco
        // para `tsc`.
        available_days: number[] | null;
        athlete_discipline_levels: Array<{
          disciplines: { code: string } | null;
          athlete_levels: { n: number } | null;
        }>;
      };
    };
  };

  const meso = microcycle.mesocycles as unknown as MesoCtx;
  const periodization = meso.periodizations;
  const athlete = periodization.athletes;
  // Presupuesto y días de ESTA semana: los del bloque, si no los del grupo
  // (salvo excepción), si no los de la ficha — la misma regla con la que el
  // motor siembra el volumen (horas-del-bloque.ts).
  const pertenencia = await fetchPertenencia(supabase, athlete.id);
  const horasDeLaSemana = horasDelBloque(
    meso.weekly_hours_target != null ? Number(meso.weekly_hours_target) : null,
    athlete.weekly_hours_target != null ? Number(athlete.weekly_hours_target) : null,
    pertenencia,
  ).horas;
  const diasDeLaSemana = diasDelAtleta(athlete.available_days, pertenencia).dias;

  if (athlete.coach_id !== user.id) {
    return Response.json(
      {
        error: "sin_permiso",
        message:
          "Esa semana es de un atleta que no es tuyo, así que no se puede generar nada en ella.",
      },
      { status: 403 },
    );
  }

  // Preferencias del coach para ESTE plan, ya saneadas: cadena vacía o solo
  // espacios cuenta como "no hay" (no se añade una sección vacía al prompt).
  const coachPreferences = periodization.preferences_text?.trim() || null;

  /* ── Stage 1: context, zone targets, week plan ──────────────────────────── */

  // SIN METODOLOGÍA NO ES UN ERROR: es un modo (spec
  // docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md §5(d)). Aquí
  // había un 400 `methodology_required` que le quitaba al coach la generación
  // de semanas entera por no haber elegido escuela — justo la opción que él
  // pide ("la de mi entrenador, que se basa en todo un poco"). Lo que
  // desaparece sin metodología no es la semana: es el JUEZ. No se compara
  // contra ninguna plantilla, no se pinta cumplimiento y no se avisa de
  // divergencia, porque no hay de qué divergir.
  const methodologyCtx = periodization.methodology_id
    ? await fetchMethodologyAiContextByPeriodizationId(periodization.id)
    : null;

  // Caso distinto y feo: el plan SÍ declara metodología pero no hay fila que
  // la respalde (FK huérfana o guidance sin sembrar). Eso no es "sin
  // metodología", es configuración rota — antes era un 404 que abortaba la
  // petición. Ahora la semana sale igual (con andamio), pero se dice: en la
  // respuesta y en el log, no en silencio.
  const methodologyRowMissing = Boolean(periodization.methodology_id) && !methodologyCtx;

  const degradedNotes: string[] = [];
  if (methodologyRowMissing) {
    degradedNotes.push(
      "La periodización declara una metodología que no existe en la base de datos: la semana se ha generado sin doctrina (sin cumplimiento ni aviso de divergencia). Revisa la metodología del plan.",
    );
  }

  // training_phases.code viene en ESPANOL (base/especifico/pico/descarga/
  // transicion/mantenimiento). Se traduce a las dos meta-fases en ingles que
  // consumen los motores — nunca se pasa el codigo espanol tal cual.
  const trainingPhaseCode = meso.training_phases?.code ?? "base";
  // 4 fases: plantillas de zonas por metodologia (methodologyCtx.phases).
  const phaseCode = toMethodologyPhaseCode(trainingPhaseCode);
  // 6 fases: motor compartido de seleccion (selectWorkoutsForMicrocycle).
  const motorPhase = motorPhaseFromTrainingPhaseCode(trainingPhaseCode);
  // phases is now a partial record — fall back to base guidance if the mapped
  // phase code has no row yet (e.g. during migration when legacy rows exist but
  // especifico/pico rows haven't been backfilled for this methodology).
  // Sin metodología no hay guidance ninguna: se cae al mismo objeto vacío, que
  // ya existía para ese hueco (los TSS min/max caen a sus defaults más abajo).
  const phaseGuidance =
    methodologyCtx?.phases[phaseCode] ??
    methodologyCtx?.phases["base"] ?? {
      phase_focus: "",
      ai_guidance: "",
      weekly_pattern: "",
      warnings: [],
      tss_weekly_min: null,
      tss_weekly_max: null,
    };

  const targetsMap = await fetchMicrocycleZoneTargets([microcycle_id]);
  const zoneTargets = targetsMap.get(microcycle_id) ?? [];

  // Get existing assignments (occupied days) for this microcycle
  const { data: existingAssignments } = await supabase
    .from("workout_assignments")
    .select("scheduled_date, workout_id")
    .eq("microcycle_id", microcycle_id);

  const weekStart = microcycle.week_start as string;

  const occupiedDays = (existingAssignments ?? [])
    .map((a) => {
      const date = new Date(a.scheduled_date + "T00:00:00Z");
      const start = new Date(weekStart + "T00:00:00Z");
      const diffMs = date.getTime() - start.getTime();
      return Math.floor(diffMs / 86400000) + 1; // 1-based day_of_week from week_start
    })
    .filter((d) => d >= 1 && d <= 7);

  // Recent assignments (last 21 days) for variety scoring.
  // Filtramos por la periodización del atleta (cadena microcycle→mesocycle→periodización)
  // para excluir workouts de semanas previas, igual que el path de chat (tools.ts).
  const recentFrom = new Date(weekStart + "T00:00:00Z");
  recentFrom.setDate(recentFrom.getDate() - 21);
  const recentFromISO = recentFrom.toISOString().slice(0, 10);

  const { data: recentAssignments } = await supabase
    .from("workout_assignments")
    .select(
      `workout_id,
       microcycles!inner ( mesocycles!inner ( periodization_id ) )`,
    )
    .gte("scheduled_date", recentFromISO)
    .eq("microcycles.mesocycles.periodization_id", periodization.id)
    .limit(200);

  const recentWorkoutIds = new Set<number>(
    (recentAssignments ?? [])
      .flatMap((a) => (a.workout_id != null ? [a.workout_id] : [])),
  );

  const tssMin = phaseGuidance.tss_weekly_min ?? 200;
  const tssMax = phaseGuidance.tss_weekly_max ?? 400;

  const weekPlanInput: WeekPlanInput = {
    // `null` cuando no hay metodología — el planner lo trata como andamio
    // declarado, no como una escuela más (ver week-planner.ts).
    methodology_code: (methodologyCtx?.methodology_code ?? null) as MethodologyCode | null,
    phase_code: phaseCode,
    target_tss: microcycle.target_tss ? Number(microcycle.target_tss) : null,
    tss_min: tssMin,
    tss_max: tssMax,
    zone_targets: zoneTargets
      .filter((t) =>
        ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(t.zone_code),
      )
      .map((t) => ({
        zone_code: t.zone_code as ZoneCode,
        target_pct: t.target_pct,
      })),
    // Sin días declarados, los ASUMIDOS (7) — no un array vacío, que
    // `effectiveDays` (week-planner.ts) confundía con "no filtrar".
    available_days: availableDaysOrAssumed(diasDeLaSemana),
    athlete_weekly_hours: horasDeLaSemana,
    occupied_days: occupiedDays,
    disciplines: ["natacion", "ciclismo", "carrera"],
  };

  // weekPlan is used for its summary metadata in the response
  const weekPlan = planWeekStructure(weekPlanInput);
  // activeSlots provides SlotProposal context (session_type, rationale, duration_min, etc.)
  // for the AI generation branch below. The motor compartido re-runs planWeekStructure
  // internally with the same parameters.
  const activeSlots = weekPlan.slots.filter((s) => s.session_type !== "rest");

  /* ── Stage 2: per-discipline level lookup (used for AI generation fallback) ── */

  const disciplineLevelMap = new Map<string, number>();
  for (const adl of (athlete.athlete_discipline_levels ?? []) as Array<{
    disciplines: { code: string } | null;
    athlete_levels: { n: number } | null;
  }>) {
    const code = adl.disciplines?.code;
    const n = adl.athlete_levels?.n;
    if (code && n != null) disciplineLevelMap.set(code, n);
  }

  /**
   * Returns the athlete's level for a given discipline.
   * If the discipline has no entry, falls back to the lowest level found
   * across all disciplines (conservative), or 5 if no levels exist at all.
   */
  function getAthleteLevel(disciplineCode: string | null): number {
    if (disciplineCode && disciplineLevelMap.has(disciplineCode)) {
      return disciplineLevelMap.get(disciplineCode)!;
    }
    // Fallback: use minimum level across disciplines (conservative),
    // or 5 if no discipline levels are configured for this athlete.
    if (disciplineLevelMap.size > 0) {
      return Math.min(...disciplineLevelMap.values());
    }
    return 5; // default mid-range when no level data exists
  }

  // Global athlete level (conservative minimum across disciplines) — passed to motor
  const athleteLevelN = getAthleteLevel(null);

  // Semana de descarga: mismo criterio que isDeloadWeekType (Motor A,
  // lib/periodization/assign-catalog-workouts.ts) — REC/RECU son descarga real
  // y AJUSTE es la semana recortada del taper. Sin esto, selectWorkoutsForMicrocycle
  // recibía isDeloadWeek=false (su default) SIEMPRE, así que toda semana de
  // descarga generada por este botón intentaba SUBIR peldaño en vez de bajarlo.
  const isDeloadWeek = isDeloadWeekType(microcycle.microcycle_type);

  /* ── Stage 3: motor compartido de selección ─────────────────────────────── */

  const selectorOutput = await selectWorkoutsForMicrocycle(
    {
      athleteId: periodization.athlete_id,
      microcycleId: microcycle_id,
      phase: motorPhase,
      methodologyId: periodization.methodology_id,
      methodologyCode: methodologyCtx?.methodology_code ?? null,
      availableDays: availableDaysOrAssumed(diasDeLaSemana),
      // Presupuesto ASUMIDO: la MISMA fuente que el motor determinista
      // (`fallbackWeeklyHours`, discipline-volume.ts). Antes era un `: 10`
      // literal — 3 h más que las 7 del motor y 4 más que las 6 del copiloto
      // de chat, para el mismo atleta sin horas declaradas. Y el ternario era
      // TRUTHY; ahora cae solo cuando ni el bloque ni la ficha declaran horas.
      // Esta ruta planifica triatlón (ver `disciplines` más arriba).
      weeklyHours: horasDeLaSemana ?? fallbackWeeklyHours("triathlon"),
      zoneTargets,
      recentWorkoutIds,
      athleteLevelN,
      isDeloadWeek,
    },
    supabase,
  );

  if (selectorOutput.warnings.length > 0) {
    console.warn("[generate-week-v2] selector warnings:", selectorOutput.warnings);
  }

  /* ── Stage 3b: existing from motor OR AI generate for each slot ─────────── */

  type ProposalRow =
    | {
        kind: "existing";
        slot: SlotProposal;
        workout_id: number;
        rationale: string;
      }
    | {
        kind: "new_suggestion";
        slot: SlotProposal;
        structure: NewWorkoutAI["structure"] & { description?: string; name?: string };
        meta: NewWorkoutAI["meta"];
        rationale: string;
      };

  const proposalRows: ProposalRow[] = [];
  let existingCount = 0;
  let newCount = 0;
  /**
   * Los slots que la IA NO pudo generar. Se acumulan para DECIRLO: antes el
   * `catch` de más abajo los rellenaba con un entreno inventado y la cuenta
   * salía completa, así que un fallo del modelo era indistinguible de un
   * éxito. Lo que no se cuenta aparte, se acaba contando como bueno.
   */
  const fallosDeSlot: Array<{ sesion: string; mensaje: string; familia: string }> = [];

  // Load available tag codes for the AI prompt
  const { data: tagRows } = await supabase
    .from("workout_tags")
    .select("code, label, dimension");
  const tagCodes = (tagRows ?? []).map((t) => t.code);

  // Build a day_of_week → SlotProposal[] queue for AI generation context.
  // Cola FIFO por día para soportar DOBLES (varias sesiones el mismo día).
  const slotsByDay = new Map<number, SlotProposal[]>();
  for (const s of activeSlots) {
    const arr = slotsByDay.get(s.day_of_week) ?? [];
    arr.push(s);
    slotsByDay.set(s.day_of_week, arr);
  }

  for (const selected of selectorOutput.slots) {
    // Recover the original SlotProposal (FIFO por día → empareja cada doble con su fuente).
    const slot: SlotProposal = slotsByDay.get(selected.dayOfWeek)?.shift() ?? {
      day_of_week: selected.dayOfWeek,
      session_type: "endurance" as const,
      discipline: selected.disciplineCode as DisciplineCode | null,
      primary_zone: selected.zoneCode as ZoneCode | null,
      duration_min: {
        min: Math.floor(selected.plannedDurationSeconds / 60),
        max: Math.ceil(selected.plannedDurationSeconds / 60),
      },
      estimated_tss: 0,
      rationale: selected.selectionReason,
    };

    if (selected.workoutId !== null) {
      // Motor found a workout in the catalog (exact match, peldano_advance, zone_fallback, or no_family)
      existingCount++;
      recentWorkoutIds.add(selected.workoutId);
      proposalRows.push({
        kind: "existing",
        slot,
        workout_id: selected.workoutId,
        rationale: slot.rationale,
      });
    } else {
      // Motor found no catalog match → AI generates a new workout structure
      newCount++;
      const catalogZone = toCatalogZone(slot.primary_zone);
      const catalogDisc = toCatalogDiscipline(slot.discipline);
      const slotLevelNForAI = getAthleteLevel(slot.discipline);

      try {
        // Sin metodología la búsqueda RAG se hace transversal (sin anclar a
        // ninguna escuela) en vez de saltarse: el conocimiento agnóstico de la
        // disciplina y la zona sigue siendo válido. `searchKnowledge` ya
        // interpreta `undefined` como "no filtres por metodología".
        const ragResults = await searchKnowledge(
          methodologyCtx
            ? `entrenamiento ${slot.discipline} en ${slot.primary_zone} metodologia ${methodologyCtx.methodology_name}`
            : `entrenamiento ${slot.discipline} en ${slot.primary_zone}`,
          {
            matchCount: 3,
            sport: sportCodeForCatalogDiscipline(catalogDisc),
            methodology: methodologyCtx?.methodology_code,
          }
        );
        // La línea de metodología DESAPARECE del prompt si no la hay. Escribir
        // "Metodología: ninguna" invitaría al modelo a inventarse una; no
        // mencionarla deja que decida por zona, duración y nivel, que es lo
        // único que este plan declara.
        let prompt = `Genera un workout para este slot:
- Disciplina: ${catalogDisc}
- Zona principal: ${catalogZone}
- Duración objetivo: ${slot.duration_min.min}-${slot.duration_min.max} minutos
- Tipo de sesión: ${slot.session_type}
${methodologyCtx ? `- Metodología: ${methodologyCtx.methodology_name}\n` : ""}- Nivel atleta (1-10): ${slotLevelNForAI}

Tags válidos (usa 2-4): ${tagCodes.join(", ")}
`;

        // PREFERENCIAS DEL COACH PARA ESTE PLAN. La pantalla del alta separa
        // "Preferencias del plan (guían a la IA)" de "Notas del plan (la IA no
        // las usa)" — la separación costó su propia columna y su migración
        // (20260809125251) — pero hasta ahora ningún prompt del plan leía la
        // columna: la promesa era falsa fuera del borrador en memoria del alta.
        // Aquí se cumple. Solo las preferencias: `notes` sigue sin viajar a
        // ningún modelo, que es exactamente lo que su rótulo promete.
        if (coachPreferences) {
          prompt += `\n=== PREFERENCIAS DEL ENTRENADOR PARA ESTE PLAN ===\n${coachPreferences}\nRespétalas siempre que no contradigan la zona, la duración o el tipo de sesión del slot.\n`;
        }

        if (ragResults && ragResults.length > 0) {
          const context = ragResults.map(r => (r.heading ? `### ${r.heading}\n` : '') + r.content).join('\n\n');
          prompt += `\n=== CONOCIMIENTO METODOLÓGICO DE REFERENCIA ===\n${context}\n`;
        }

        prompt += `\nEl campo rationale debe ser 1 frase en español explicando por qué este workout.
La suma de duration_s de todos los bloques debe estar entre ${slot.duration_min.min * 60} y ${slot.duration_min.max * 60} segundos.
Usa solo zonas válidas: ${VALID_ZONES.join(", ")}. Si la zona principal del slot es Z1 o Z2, genera un workout COMPLETO en esa zona — no lo escales a Z3.`;

        // generateObjectGuarded (no generateObject crudo, audit
        // motores-duplicados 2026-08-11): antes sin guarda — una llamada
        // colgada aquí dejaba toda la generación de la semana (todos los
        // slots restantes) sin responder, no solo este slot.
        // LA LEY DURA (`violacionesDeBloques`, la misma de «Pide un entreno»):
        // si lo del modelo no la cumple, UN reintento con sus violaciones; si
        // sigue sin cumplirla, el slot NO se guarda y se cuenta en `fallos`.
        let aiWorkout: NewWorkoutAI | null = null;
        let violaciones: string[] = [];
        for (let intento = 1; intento <= 2 && aiWorkout == null; intento++) {
          const promptDelIntento =
            intento === 1
              ? prompt
              : `${prompt}\n\nTu propuesta anterior NO vale por esto:\n${violaciones.map((v) => `- ${v}`).join("\n")}\nCorrígela.`;
          const result = await generateObjectGuarded({
            model: modelFor("week_generation"),
            schema: NewWorkoutSchema,
            system: `Eres un entrenador experto de triatlón. Genera la estructura de un entrenamiento específico.
El workout debe ser realista y ejecutable. Respeta estrictamente los parámetros del slot.
Genera solo el objeto JSON solicitado, sin explicaciones adicionales.

LAS 8 ZONAS DE LA APP (Cejuela; Z2, Z4 y Z6 son los hitos: umbral aeróbico, umbral anaeróbico y VO2max) en ${catalogDisc}:
${zonasParaPrompt(catalogDisc)}

REGLAS CRÍTICAS — NUNCA violar:
1. CALENTAMIENTOS: el primer bloque SIEMPRE empieza en Z1 (suave, conversacional). Puede subir progresivamente a Z2 en los últimos 2-3 minutos como activación. NUNCA Z3 o superior, ni siquiera si el workout principal es Z6/Z7/Z8.
2. COOLDOWNS / VUELTAS A LA CALMA: SIEMPRE en Z1. Sin excepciones.
3. RECUPERACIONES entre intervalos de calidad: Z1 (suave) o Z2 (activa) según la intensidad del intervalo. Para Z6+ usar Z1 entre series.
4. RODAJES AERÓBICOS / LONG: Z1 (aeróbico extensivo, por debajo del umbral aeróbico) es el trabajo principal — en Cejuela el rodaje fácil es Z1. Z2 es el umbral aeróbico (VT1): solo cuando la zona del slot es Z2. NUNCA en Z3 (sería entre umbrales, no aeróbico).
5. RECOVERY ACTIVO (día post-HIT): todo Z1, no subir a Z2.
6. Si la zona del slot es Z3, el bloque principal es Z3. Pero el calentamiento sigue siendo Z1→Z2 y el cooldown Z1.
7. Si la zona del slot es Z6/Z7/Z8: calentamiento Z1 con activadores cortos al final (4×20" pickups), bloque principal en la zona pedida, recuperaciones Z1, cooldown Z1.
8. NUNCA asignes una zona más alta que la zona principal del slot al bloque de trabajo principal.`,
            prompt: promptDelIntento,
          });

          // Una fila por llamada REAL al modelo: este generateObject corre una
          // vez por slot sin match de catálogo (dos, si hubo reintento).
          await recordAiUsage({
            task: "week_generation",
            usage: result.usage,
            metadata: { microcycle_id, athlete_id: periodization.athlete_id, intento },
            // Cast: la interfaz mínima del helper no admite el cliente tipado.
            supabase: supabase,
            userId: user.id,
          });

          // Contra lo que se PIDIÓ (la disciplina y la zona del slot), no
          // contra lo que la IA dice haber escrito.
          violaciones = violacionesDeBloques(result.object.structure.blocks, catalogDisc, catalogZone);
          if (violaciones.length === 0) aiWorkout = result.object;
        }

        if (aiWorkout == null) {
          fallosDeSlot.push({
            sesion: `${slot.session_type} (${catalogDisc})`,
            mensaje: `La sesión de la IA no cumple la ley dura y no se ha guardado: ${violaciones.join("; ")}.`,
            familia: "ley_dura",
          });
          continue;
        }
        proposalRows.push({
          kind: "new_suggestion",
          slot,
          structure: { ...aiWorkout.structure, description: aiWorkout.description, name: aiWorkout.name },
          meta: aiWorkout.meta,
          rationale: aiWorkout.rationale,
        });
      } catch (err) {
        // ⚠️ AQUÍ SE MENTÍA. Este `catch` fabricaba una propuesta de UN SOLO
        // bloque —con `notes: "… — generado con fallback"`— y la metía en el
        // lote como si la hubiera escrito la IA. Después hacía `newCount--` y
        // `newCount++`, o sea: la cuenta NO cambiaba. El entrenador recibía un
        // toast VERDE diciendo «7 propuestas creadas» y entre ellas había
        // sesiones inventadas por el manejador de errores.
        //
        // Es la misma familia que «Listo: 116» con 30 escrituras que no
        // ocurrieron: no es que el fallo no se viera, es que se disfrazaba de
        // éxito. Un entreno inventado por un `catch` es peor que un hueco,
        // porque el hueco se ve y el entreno falso se prescribe.
        //
        // Ahora el slot que falla NO produce propuesta y se cuenta aparte,
        // para poder decirlo en pantalla.
        const descrito = registrarError("ai.generate_week_v2.slot", err, {
          // `user` (el de `coachDeLaRuta()` al entrar), no `authUser`: ése se
          // declara más abajo, al ir a insertar.
          userId: user.id,
          contexto: {
            microcycle_id,
            session_type: slot.session_type,
            discipline: catalogDisc,
          },
        });
        fallosDeSlot.push({
          sesion: `${slot.session_type} (${catalogDisc})`,
          mensaje: descrito.mensaje,
          familia: descrito.familia,
        });
      }
    }
  }

  /* ── Stage 4: insert all proposals ─────────────────────────────────────── */

  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) {
    return Response.json(
      {
        error: "sesion_caducada",
        message:
          "Tu sesión ha caducado. Vuelve a entrar con tu usuario y podrás seguir donde lo dejaste.",
      },
      { status: 401 },
    );
  }

  const batchId = crypto.randomUUID();

  const insertRows = proposalRows.map((p) => {
    const scheduledDate = addDaysISO(weekStart, p.slot.day_of_week - 1);

    if (p.kind === "existing") {
      return {
        user_id: authUser.id,
        microcycle_id,
        batch_id: batchId,
        status: "pending",
        scheduled_date: scheduledDate,
        workout_id: p.workout_id,
        rationale: p.rationale,
      };
    } else {
      return {
        user_id: authUser.id,
        microcycle_id,
        batch_id: batchId,
        status: "pending",
        scheduled_date: scheduledDate,
        workout_id: null,
        proposed_workout_structure: p.structure,
        proposed_workout_meta: p.meta,
        rationale: p.rationale,
      };
    }
  });

  if (insertRows.length === 0) {
    // Dos motivos MUY distintos caían aquí con el mismo texto: que la semana
    // no tuviera nada que generar (normal) y que la IA hubiera fallado en
    // TODOS los slots (grave). Ahora se distinguen, porque lo que el
    // entrenador tiene que hacer no es lo mismo.
    if (fallosDeSlot.length > 0) {
      return Response.json(
        {
          error: "todos_los_slots_fallaron",
          message:
            `No se ha podido generar ningún entreno de esta semana (${fallosDeSlot.length} ` +
            `${fallosDeSlot.length === 1 ? "intento" : "intentos"}). ${fallosDeSlot[0]!.mensaje}`,
          fallos: fallosDeSlot,
        },
        { status: 502 },
      );
    }
    return Response.json(
      {
        error: "no_slots",
        message:
          "Esta semana no tiene ningún hueco de entreno que rellenar. " +
          "Revisa los días y las horas del plan antes de volver a pedirlo.",
      },
      { status: 400 },
    );
  }

  const { error: insertError } = await supabase
    .from("ai_workout_proposals")
    .insert(insertRows);

  if (insertError) {
    console.error("[generate-week-v2] insert error:", {
      message: insertError.message,
      code: (insertError as { code?: string }).code,
      details: (insertError as { details?: string }).details,
      hint: (insertError as { hint?: string }).hint,
    });
    logEvent({
      event: "ai.generate_week_v2",
      level: "error",
      user_id: authUser.id,
      microcycle_id,
      status: "insert_error",
      error: insertError.message,
    });
    return Response.json(
      {
        error: "no_se_guardo",
        // La IA SÍ generó los entrenos; lo que falló fue guardarlos. Decirlo
        // importa: no tiene que rehacer el trabajo, tiene que reintentar.
        message: registrarError("ai.generate_week_v2.insert", insertError, {
          userId: authUser.id,
          queIntentaba: "Los entrenos se generaron pero no se han podido guardar",
          contexto: { microcycle_id, filas: insertRows.length },
        }).mensaje,
      },
      { status: 500 },
    );
  }

  logEvent({
    event: "ai.generate_week_v2",
    user_id: authUser.id,
    microcycle_id,
    batch_id: batchId,
    count: insertRows.length,
    existing_count: existingCount,
    new_count: newCount,
    // Qué doctrina midió esta semana: su código, "none" cuando el plan no tiene
    // metodología (modo legítimo), o "missing_row" cuando la declara pero no
    // existe (configuración rota). Sin este campo, "sin metodología" y "plan
    // roto" se veían igual en el log: como nada.
    methodology: methodologyCtx?.methodology_code ?? (methodologyRowMissing ? "missing_row" : "none"),
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return Response.json({
    batch_id: batchId,
    count: insertRows.length,
    existing_count: existingCount,
    new_count: newCount,
    methodology_summary: weekPlan.methodology_summary,
    // Sin metodología, el planner ya mete su aviso en `notes`; los de aquí son
    // los que el planner no puede saber (la metodología declarada que no existe).
    notes: [...degradedNotes, ...weekPlan.notes],
    total_tss_estimate: weekPlan.total_tss_estimate,
    /** false = esta semana no se ha comparado contra ninguna plantilla. */
    has_methodology: Boolean(methodologyCtx),
    /**
     * Los slots que la IA no pudo generar. Viaja SIEMPRE (vacío cuando no hay
     * ninguno) para que el cliente no tenga que adivinar si la cuenta está
     * completa: `count` son las que hay, `fallos` son las que faltan.
     */
    fallos: fallosDeSlot,
  });
}
