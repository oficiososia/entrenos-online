import "server-only";

import { generateObject } from "ai";

import { modelFor } from "@/lib/ai/model-config";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  fetchMethodologyAiContextByPeriodizationId,
  buildMethodologyPromptSection,
} from "@/lib/ai/methodology-context";
import { fetchMicrocycleZoneTargets } from "@/lib/methodologies/queries";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";
import { logEvent } from "@/lib/logger";
import { addDaysISO } from "@/lib/ai/generate-week-utils";

/* -------------------------------------------------------------------------- */
/* Schemas                                                                     */
/* -------------------------------------------------------------------------- */

const InputSchema = z.object({
  microcycle_id: z.string().uuid(),
});

const ProposalsSchema = z.object({
  rationale: z
    .string()
    .describe("1-2 frases en español explicando la estrategia de la semana"),
  total_tss_estimate: z.number(),
  assignments: z
    .array(
      z.object({
        day_of_week: z
          .number()
          .int()
          .min(1)
          .max(7)
          .describe("1=lunes, 7=domingo"),
        scheduled_time: z
          .string()
          .nullable()
          .describe("HH:MM o null"),
        workout_id: z
          .number()
          .int()
          .positive()
          .nullable()
          .describe("ID numérico de workout de la biblioteca"),
        custom_description: z
          .string()
          .nullable()
          .describe(
            "Si workout_id es null, descripción libre del entrenamiento",
          ),
        primary_zone: z
          .enum(["Z1", "Z2", "Z3", "Z4", "Z5"])
          .describe("Zona predominante"),
        estimated_tss: z.number(),
        rationale: z
          .string()
          .describe("Por qué este entreno este día"),
      }),
    )
    .min(3)
    .max(7),
});

/* -------------------------------------------------------------------------- */
/* POST /api/ai/generate-week                                                  */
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

  /* 1. Load microcycle + mesocycle + periodization + athlete */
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

  /* 2. Verify coach ownership */
  if (athlete.coach_id !== user.id) {
    return new Response("Forbidden", { status: 403 });
  }

  /* 3. Require a methodology */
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

  /* 4. Load methodology AI context */
  const methodologyCtx = await fetchMethodologyAiContextByPeriodizationId(
    periodization.id,
  );
  if (!methodologyCtx) {
    return new Response("Methodology not found", { status: 404 });
  }

  /* 5. Map training phase code to methodology phase */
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

  /* 6. Zone targets for this microcycle */
  const targetsMap = await fetchMicrocycleZoneTargets([microcycle_id]);
  const targets = targetsMap.get(microcycle_id) ?? [];

  /* 7. Existing assignments (days already occupied) */
  const { data: existingAssignments } = await supabase
    .from("workout_assignments")
    .select("scheduled_date")
    .eq("microcycle_id", microcycle_id);

  const occupiedDays = new Set(
    (existingAssignments ?? []).map((a) => a.scheduled_date),
  );

  /* 8. Sample workouts from library */
  const { data: candidateWorkouts } = await supabase
    .from("workouts")
    .select(
      `id, description,
       workout_blocks (
         target_duration_seconds,
         zones ( code ),
         disciplines ( code )
       )`,
    )
    .limit(40);

  /* 9. Build prompt */
  const methodologySection = buildMethodologyPromptSection(methodologyCtx);
  const weekStart = microcycle.week_start;

  // Debug: log shape of first workout to detect PostgREST array vs object issues
  if (candidateWorkouts && candidateWorkouts.length > 0) {
    const sample = candidateWorkouts[0] as Record<string, unknown>;
    console.log("[generate-week] sample workout keys:", Object.keys(sample));
    if ("workout_blocks" in sample) {
      const wb = sample.workout_blocks;
      console.log("[generate-week] workout_blocks type:", Array.isArray(wb) ? "array" : typeof wb);
    }
  }

  const systemPrompt = `Eres un asistente experto de planificación de entrenamiento de triatlón. Tu trabajo es diseñar una semana de entrenos completa respetando una metodología específica.

REGLAS OBLIGATORIAS:
- Respeta la distribución por zonas objetivo del microciclo (si hay targets).
- Respeta el target_tss del microciclo (±10%). Si no hay target_tss, usa el rango de la fase.
- Respeta el patrón semanal recomendado de la metodología.
- Respeta los warnings de la fase (no consecutivos sin recovery, etc.).
- Usa workouts de la biblioteca cuando encajen (workout_id). Si no encuentras uno adecuado, usa custom_description con workout_id null.
- No propongas en días ya ocupados.
- Cada propuesta debe explicar brevemente POR QUÉ ese día.
- Respeta los días disponibles del atleta.`;

  const tssMin = phaseGuidance.tss_weekly_min;
  const tssMax = phaseGuidance.tss_weekly_max;
  const targetTssFallback =
    tssMin !== null && tssMax !== null
      ? `${tssMin}–${tssMax} (rango de fase)`
      : "no especificado";

  const userPrompt = `${methodologySection}

## Microciclo a planificar
- Atleta: ${athlete.first_name} ${athlete.last_name}
- Fase de entrenamiento: ${trainingPhaseCode} → fase metodología: ${phaseCode}
- Semana del: ${weekStart}
- Target TSS: ${microcycle.target_tss != null ? microcycle.target_tss : `no fijado — usa ${targetTssFallback}`}
- Target intensity: ${microcycle.intensity_target ?? "según metodología"}
- Días disponibles del atleta (1=Lun..7=Dom): ${athlete.available_days.length > 0 ? athlete.available_days.join(", ") : "todos"}

## Distribución de zonas objetivo (% del tiempo total)
${
  targets.length > 0
    ? targets.map((t) => `- ${t.zone_code}: ${t.target_pct}%`).join("\n")
    : "Sin targets de zona definidos — aplica la distribución de la metodología."
}

## Días ya ocupados (NO programes en estas fechas)
${Array.from(occupiedDays).join(", ") || "Ninguno"}

## Catálogo de workouts disponibles (muestra de hasta 20)
${(candidateWorkouts ?? [])
  .filter((w): w is NonNullable<typeof w> => w != null && w.id != null)
  .slice(0, 20)
  .map((w) => {
    const rawBlocks = (w as { workout_blocks?: unknown }).workout_blocks;
    const blocks = Array.isArray(rawBlocks)
      ? (rawBlocks as Array<{
          target_duration_seconds: number | null;
          zones: { code: string } | { code: string }[] | null;
          disciplines: { code: string } | { code: string }[] | null;
        }>)
      : [];
    const blockSummary = blocks
      .map((b) => {
        // PostgREST puede devolver la relación como objeto o como array de 1
        const zoneRel = b?.zones;
        const z = Array.isArray(zoneRel)
          ? zoneRel[0]?.code ?? "Z?"
          : zoneRel?.code ?? "Z?";
        const discRel = b?.disciplines;
        const d = Array.isArray(discRel)
          ? discRel[0]?.code ?? "?"
          : discRel?.code ?? "?";
        const min = Math.round((b?.target_duration_seconds ?? 0) / 60);
        return `${d}:${z} ${min}min`;
      })
      .join("+");
    return `- ID ${w.id}: ${(w.description ?? "(sin desc)").slice(0, 50)} [${blockSummary}]`;
  })
  .join("\n")}

Genera entre 5 y 7 propuestas de entrenamiento para los días libres de la semana. Sé concreto en los rationales.`;

  /* 10. Generate proposals with AI */
  let aiObject: z.infer<typeof ProposalsSchema>;
  try {
    const result = await generateObject({
      model: modelFor("week_generation"),
      schema: ProposalsSchema,
      system: systemPrompt,
      prompt: userPrompt,
    });
    aiObject = result.object;
  } catch (err) {
    console.error("[generate-week] generateObject error:", err);
    logEvent({
      event: "ai.generate_week",
      level: "error",
      user_id: user.id,
      microcycle_id,
      status: "error",
      error: err instanceof Error ? err.message : String(err),
    });
    return new Response("AI generation failed", { status: 502 });
  }

  /* 11. Persist proposals */
  const batchId = crypto.randomUUID();

  // Use the auth user ID explicitly to satisfy RLS (user_id = auth.uid()).
  // requireUser() already returns the auth User, but we re-confirm here to
  // make the intent clear and guard against any future refactor.
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Validate workout_ids against the candidate pool.
  // Only integer IDs that actually exist in the fetched catalog are kept;
  // everything else (hallucinated IDs, IDs outside the sample) is nulled out
  // to avoid FK violations on workouts.id.
  const candidateIds = new Set(
    (candidateWorkouts ?? [])
      .filter((w): w is NonNullable<typeof w> => w != null && w.id != null)
      .map((w) => w.id),
  );

  const inserts = aiObject.assignments.map((a) => {
    const scheduledDate = addDaysISO(weekStart, a.day_of_week - 1);
    // Only keep workout_id if it exists in the candidate pool
    const resolvedWorkoutId =
      a.workout_id !== null &&
      typeof a.workout_id === "number" &&
      candidateIds.has(a.workout_id)
        ? a.workout_id
        : null;

    return {
      user_id: authUser.id,
      microcycle_id,
      batch_id: batchId,
      status: "pending",
      scheduled_date: scheduledDate,
      scheduled_time: a.scheduled_time ?? null,
      workout_id: resolvedWorkoutId,
      rationale: a.rationale,
    };
  });

  const { error: insertError } = await supabase
    .from("ai_workout_proposals")
    .insert(inserts);

  if (insertError) {
    console.error("[generate-week] insert error:", {
      message: insertError.message,
      code: (insertError as { code?: string }).code,
      details: (insertError as { details?: string }).details,
      hint: (insertError as { hint?: string }).hint,
      sample_row: inserts[0],
    });
    logEvent({
      event: "ai.generate_week",
      level: "error",
      user_id: authUser.id,
      microcycle_id,
      status: "insert_error",
      error: insertError.message,
    });
    return new Response("Failed to save proposals", { status: 500 });
  }

  logEvent({
    event: "ai.generate_week",
    user_id: authUser.id,
    microcycle_id,
    batch_id: batchId,
    count: inserts.length,
    status: "ok",
    duration_ms: Date.now() - startedAt,
  });

  return Response.json({
    batch_id: batchId,
    count: inserts.length,
    rationale: aiObject.rationale,
    total_tss_estimate: aiObject.total_tss_estimate,
  });
}
