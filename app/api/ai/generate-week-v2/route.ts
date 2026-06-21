import "server-only";

import { generateObject } from "ai";
import { z } from "zod";

import { modelFor } from "@/lib/ai/model-config";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  fetchMethodologyAiContextByPeriodizationId,
} from "@/lib/ai/methodology-context";
import { fetchMicrocycleZoneTargets } from "@/lib/methodologies/queries";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import { logEvent } from "@/lib/logger";
import { addDaysISO } from "@/lib/ai/generate-week-utils";
import {
  planWeekStructure,
} from "@/lib/ai/week-planner";
import type { WeekPlanInput, SlotProposal, MethodologyCode, ZoneCode, DisciplineCode } from "@/lib/ai/week-planner";
import {
  findCatalogMatches,
  type CatalogWorkout,
} from "@/lib/ai/workout-matcher";

/* -------------------------------------------------------------------------- */
/* Input schema                                                                 */
/* -------------------------------------------------------------------------- */

const InputSchema = z.object({
  microcycle_id: z.string().uuid(),
});

/* -------------------------------------------------------------------------- */
/* AI schema for new workout generation                                        */
/* -------------------------------------------------------------------------- */

const VALID_ZONES = ["Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;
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

/** Map a slot's primary_zone to the nearest valid catalog zone.
 * Z1 recovery → use Z3 as minimum for AI generation (Z1/Z2 are pure aerobic,
 * we don't generate new workouts for them — catalog match handles those).
 * Z2 endurance → map to Z3 for AI generation fallback only.
 */
function toCatalogZone(zone: ZoneCode | null): (typeof VALID_ZONES)[number] {
  if (!zone || zone === "Z1" || zone === "Z2") return "Z3";
  if (["Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(zone)) {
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

/* -------------------------------------------------------------------------- */
/* POST /api/ai/generate-week-v2                                               */
/* -------------------------------------------------------------------------- */

export async function POST(req: Request) {
  const startedAt = Date.now();
  const user = await requireUser();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "validation_error", issues: parsed.error.flatten() },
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
      id, week_start, target_tss, intensity_target,
      mesocycles!inner (
        id, phase_id,
        training_phases ( code, name ),
        periodizations!inner (
          id, name, athlete_id, methodology_id,
          athletes!inner (
            id, first_name, last_name, weekly_hours_target, coach_id,
            available_days
          )
        )
      )
    `,
    )
    .eq("id", microcycle_id)
    .single();

  if (microErr || !microcycle) {
    return new Response("Not found", { status: 404 });
  }

  type MesoCtx = {
    id: string;
    phase_id: number;
    training_phases: { code: string; name: string } | null;
    periodizations: {
      id: string;
      name: string;
      athlete_id: string;
      methodology_id: string | null;
      athletes: {
        id: string;
        first_name: string;
        last_name: string;
        weekly_hours_target: number | null;
        coach_id: string;
        available_days: number[];
      };
    };
  };

  const meso = microcycle.mesocycles as unknown as MesoCtx;
  const periodization = meso.periodizations;
  const athlete = periodization.athletes;

  if (athlete.coach_id !== user.id) {
    return new Response("Forbidden", { status: 403 });
  }

  if (!periodization.methodology_id) {
    return Response.json(
      {
        error: "methodology_required",
        message:
          "La periodización debe tener una metodología asignada para generar la semana con IA.",
      },
      { status: 400 },
    );
  }

  /* ── Stage 1: planWeekStructure() ──────────────────────────────────────── */

  const methodologyCtx = await fetchMethodologyAiContextByPeriodizationId(
    periodization.id,
  );
  if (!methodologyCtx) {
    return new Response("Methodology not found", { status: 404 });
  }

  const trainingPhaseCode = meso.training_phases?.code ?? "base";
  const phaseCode = toMethodologyPhaseCode(trainingPhaseCode);
  // phases is now a partial record — fall back to base guidance if the mapped
  // phase code has no row yet (e.g. during migration when legacy rows exist but
  // especifico/pico rows haven't been backfilled for this methodology).
  const phaseGuidance =
    methodologyCtx.phases[phaseCode] ??
    methodologyCtx.phases["base"] ?? {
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

  // Recent assignments (last 2 weeks) for variety scoring
  const twoWeeksAgo = addDaysISO(weekStart, -14);
  const { data: recentAssignments } = await supabase
    .from("workout_assignments")
    .select("workout_id")
    .eq("microcycle_id", microcycle_id) // same microcycle for recent, or cross-microcycle if needed
    .gte("scheduled_date", twoWeeksAgo);

  const recentWorkoutIds = new Set<number>(
    (recentAssignments ?? [])
      .flatMap((a) => (a.workout_id != null ? [a.workout_id] : [])),
  );

  const tssMin = phaseGuidance.tss_weekly_min ?? 200;
  const tssMax = phaseGuidance.tss_weekly_max ?? 400;

  const weekPlanInput: WeekPlanInput = {
    methodology_code: methodologyCtx.methodology_code as MethodologyCode,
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
    available_days: (athlete.available_days ?? []) as number[],
    athlete_weekly_hours: athlete.weekly_hours_target
      ? Number(athlete.weekly_hours_target)
      : null,
    occupied_days: occupiedDays,
    disciplines: ["natacion", "ciclismo", "carrera"],
  };

  const weekPlan = planWeekStructure(weekPlanInput);
  const activeSlots = weekPlan.slots.filter((s) => s.session_type !== "rest");

  /* ── Stage 2: catalog matching ──────────────────────────────────────────── */

  // Load catalog: workouts joined to workout_blocks for discipline/zone/duration
  // The real schema: workouts.block_id → workout_blocks.(discipline_id, zone_id, target_duration_seconds, level_id)
  const { data: catalogRaw } = await supabase
    .from("workouts")
    .select(
      `
      id, description, block_id,
      workout_blocks!inner (
        discipline_id, zone_id, target_duration_seconds, level_id,
        disciplines!inner ( code ),
        zones!inner ( code ),
        athlete_levels!inner ( n )
      )
    `,
    )
    .limit(300);

  // Normalize catalog rows
  const catalog: CatalogWorkout[] = (catalogRaw ?? [])
    .filter((w): w is NonNullable<typeof w> => w != null && w.id != null)
    .map((w) => {
      const wb = (w as Record<string, unknown>).workout_blocks as Record<
        string,
        unknown
      >;
      const discRel = wb?.disciplines as { code: string } | null;
      const zoneRel = wb?.zones as { code: string } | null;
      const levelRel = wb?.athlete_levels as { n: number } | null;

      return {
        id: w.id as number,
        description: (w.description as string) ?? "",
        block_id: w.block_id as number,
        discipline_code: discRel?.code ?? "",
        zone_code: zoneRel?.code ?? "",
        target_duration_seconds: wb?.target_duration_seconds as number | null,
        level_n: levelRel?.n ?? 5,
      };
    })
    .filter((w) => w.discipline_code !== "" && w.zone_code !== "");

  // Athlete level — default to 5 if not available on the athlete record
  const athleteLevelN = 5;

  /* ── Stage 3: per-slot match or AI generate ─────────────────────────────── */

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

  // Load available tag codes for the AI prompt
  const { data: tagRows } = await supabase
    .from("workout_tags")
    .select("code, label, dimension");
  const tagCodes = (tagRows ?? []).map((t) => t.code);

  for (const slot of activeSlots) {
    const matches = findCatalogMatches(
      slot,
      catalog,
      recentWorkoutIds,
      athleteLevelN,
    );
    const best = matches[0]?.workout ?? null;

    if (best) {
      existingCount++;
      recentWorkoutIds.add(best.id); // prevent same workout for multiple slots
      proposalRows.push({
        kind: "existing",
        slot,
        workout_id: best.id,
        rationale: slot.rationale,
      });
    } else {
      // AI generates a new workout structure
      newCount++;
      const catalogZone = toCatalogZone(slot.primary_zone);
      const catalogDisc = toCatalogDiscipline(slot.discipline);

      try {
        const result = await generateObject({
          model: modelFor("week_generation"),
          schema: NewWorkoutSchema,
          system: `Eres un entrenador experto de triatlón. Genera la estructura de un entrenamiento específico.
El workout debe ser realista y ejecutable. Respeta estrictamente los parámetros del slot.
Genera solo el objeto JSON solicitado, sin explicaciones adicionales.

REGLA DE ZONAS (sistema Friel 8 zonas):
- Z1 (Recovery, <55% FTP): calentamientos, vueltas a la calma, recovery activa
- Z2 (Aerobic Endurance, 56-75% FTP): rodajes base, largos aeróbicos, último tramo del calentamiento (progresivo)
- Z3 (Tempo, 76-90% FTP): sweet spot bajo — solo si la metodología lo pide explícitamente
- Z4 (Sub-threshold, 91-99% FTP): umbral sub-máximo
- Z5 (Threshold, 100-105% FTP): umbral exacto
- Z6 (VO2max, 106-120% FTP): intervalos VO2max de alta intensidad
- Z7 (Anaerobic, >120% FTP): capacidad anaeróbica, intervalos muy cortos
- Z8 (Sprint/Neuromuscular): potencia pura, sprints

REGLAS CRÍTICAS — NUNCA violar:
1. CALENTAMIENTOS: el primer bloque SIEMPRE empieza en Z1 (suave, conversacional). Puede subir progresivamente a Z2 en los últimos 2-3 minutos como activación. NUNCA Z3 o superior, ni siquiera si el workout principal es Z6/Z7/Z8.
2. COOLDOWNS / VUELTAS A LA CALMA: SIEMPRE en Z1. Sin excepciones.
3. RECUPERACIONES entre intervalos de calidad: Z1 (suave) o Z2 (activa) según la intensidad del intervalo. Para Z6+ usar Z1 entre series.
4. RODAJES AERÓBICOS / LONG: Z2 puro (es el work principal). NUNCA en Z1 (sería demasiado suave) ni en Z3 (sería tempo, no aeróbico).
5. RECOVERY ACTIVO (día post-HIT): todo Z1, no subir a Z2.
6. Si la zona del slot es Z3, el bloque principal es Z3. Pero el calentamiento sigue siendo Z1→Z2 y el cooldown Z1.
7. Si la zona del slot es Z6/Z7/Z8: calentamiento Z1 con activadores cortos al final (4×20" pickups), bloque principal en la zona pedida, recuperaciones Z1, cooldown Z1.
8. NUNCA asignes una zona más alta que la zona principal del slot al bloque de trabajo principal.`,
          prompt: `Genera un workout para este slot:
- Disciplina: ${catalogDisc}
- Zona principal: ${catalogZone}
- Duración objetivo: ${slot.duration_min.min}-${slot.duration_min.max} minutos
- Tipo de sesión: ${slot.session_type}
- Metodología: ${methodologyCtx.methodology_name}
- Nivel atleta (1-10): ${athleteLevelN}

Tags válidos (usa 2-4): ${tagCodes.join(", ")}

El campo rationale debe ser 1 frase en español explicando por qué este workout.
La suma de duration_s de todos los bloques debe estar entre ${slot.duration_min.min * 60} y ${slot.duration_min.max * 60} segundos.
Usa solo zonas válidas: ${VALID_ZONES.join(", ")}.`,
        });

        const aiWorkout = result.object;
        proposalRows.push({
          kind: "new_suggestion",
          slot,
          structure: { ...aiWorkout.structure, description: aiWorkout.description, name: aiWorkout.name },
          meta: aiWorkout.meta,
          rationale: aiWorkout.rationale,
        });
      } catch (err) {
        console.error("[generate-week-v2] AI generation error for slot:", slot.session_type, err);
        // Fallback: use rationale from slot, skip this slot (don't block batch)
        newCount--;
        // Still add as a minimal proposal so the batch has something
        proposalRows.push({
          kind: "new_suggestion",
          slot,
          structure: {
            blocks: [
              {
                duration_s: slot.duration_min.min * 60,
                zone_code: catalogZone,
                discipline_code: catalogDisc,
                notes: `${slot.session_type} — generado con fallback`,
              },
            ],
            description: `${slot.session_type} ${catalogDisc} ${catalogZone}`,
            name: `${slot.session_type} ${catalogDisc}`,
          },
          meta: {
            discipline_code: catalogDisc,
            primary_zone: catalogZone,
            level_n: athleteLevelN,
            objective_code: "mantenimiento",
            tags: [],
            total_duration_s: slot.duration_min.min * 60,
          },
          rationale: slot.rationale,
        });
        newCount++;
      }
    }
  }

  /* ── Stage 4: insert all proposals ─────────────────────────────────────── */

  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) {
    return new Response("Unauthorized", { status: 401 });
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
    return Response.json(
      { error: "no_slots", message: "No se generaron slots activos para esta semana." },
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
    return new Response("Failed to save proposals", { status: 500 });
  }

  logEvent({
    event: "ai.generate_week_v2",
    user_id: authUser.id,
    microcycle_id,
    batch_id: batchId,
    count: insertRows.length,
    existing_count: existingCount,
    new_count: newCount,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return Response.json({
    batch_id: batchId,
    count: insertRows.length,
    existing_count: existingCount,
    new_count: newCount,
    methodology_summary: weekPlan.methodology_summary,
    notes: weekPlan.notes,
    total_tss_estimate: weekPlan.total_tss_estimate,
  });
}
