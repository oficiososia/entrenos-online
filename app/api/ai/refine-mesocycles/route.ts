/**
 * POST /api/ai/refine-mesocycles: pide a la IA que refine la estructura de mesociclos
 * de una periodización a partir del atleta, la metodología y las notas del entrenador.
 * Con límite de ritmo por usuario. Exporta el tipo `RefineMesocyclesOutput`.
 *
 * Sigue en uso: lo llaman por fetch components/periodization/new-periodization-dialog.tsx
 * y conversational-periodization.tsx; mesocycle-refine-card.tsx importa su tipo.
 */

import { generateObject } from "ai";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { checkRateLimit } from "@/lib/rate-limit";
import { repairMesocycleWeeks, totalWeeksBetween } from "@/lib/ai/refine-mesocycles-utils";

// Rate-limit por usuario+ruta. Ruta de IA cara (LLM); tope 10/min.
// NOTA: `lib/rate-limit.ts` es SOLO-MEMORIA (per-instance) — no sirve en
// multi-instancia; para v1 (un entrenador) basta. Migrar a Vercel KV / Upstash
// si se llega a multiusuario: el hook queda listo (cambiar checkRateLimit).
const AI_RATE_MAX = 10;
const AI_RATE_WINDOW_MS = 60_000;
import { resolveAthleteContext } from "@/lib/orchestrator/resolve-athlete-context";
import { METHODOLOGY_CODES } from "@/lib/methodologies/queries";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const META_PHASES = ["base", "build", "peak", "race"] as const;

const InputSchema = z.object({
  athlete_id: z.string().uuid(),
  methodology_code: z.enum(METHODOLOGY_CODES),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  event_date: z.string().nullable().optional(),
  event_type: z.string().nullable().optional(),
  target_event: z.string().nullable().optional(),
  /**
   * Free-text note from the coach (periodizations.notes / dialog notes field).
   * Injected into the AI prompt so the refinement considers individual athlete context.
   */
  coach_note: z.string().nullable().optional(),
  initial_proposal: z.array(
    z.object({
      phase_code: z.string(),
      meta_phase: z.enum(META_PHASES),
      start_date: z.string(),
      end_date: z.string(),
      weeks: z.number(),
    }),
  ),
});

const OutputSchema = z.object({
  rationale: z
    .string()
    .describe(
      "2-3 frases en español explicando los cambios respecto a la propuesta inicial",
    ),
  refined: z
    .array(
      z.object({
        phase_code: z
          .string()
          .describe("Mismo código de training_phases que vino"),
        meta_phase: z.enum(META_PHASES),
        start_date: z
          .string()
          .describe("YYYY-MM-DD, debe seguir siendo lunes (ISO week)"),
        end_date: z
          .string()
          .describe("YYYY-MM-DD, último día del mesociclo"),
        weeks: z.number().int().min(1),
        // Sin `notes`: el texto por bloque iba a `mesocycles.notes`, la columna
        // vieja del objetivo del bloque, retirada el 12-oct. El objetivo vive
        // en `coach_block_objective` y lo escribe el entrenador.
        rationale: z
          .string()
          .describe("Por qué este mesociclo dura lo que dura (1 frase)"),
      }),
    )
    .min(1)
    .max(8),
});

export type RefineMesocyclesOutput = z.infer<typeof OutputSchema>;

// ---------------------------------------------------------------------------
// POST /api/ai/refine-mesocycles
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  // 1. Auth
  const user = await requireUser();

  // 1b. Rate-limit por usuario+ruta (ver nota sobre solo-memoria arriba).
  const rl = checkRateLimit(
    `${user.id}:refine-mesocycles`,
    AI_RATE_MAX,
    AI_RATE_WINDOW_MS,
  );
  if (!rl.ok) {
    const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 1000) / 1000));
    return new Response("Demasiados refinamientos seguidos. Prueba en un momento.", {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    });
  }

  // 2. Parse + validate input
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("JSON inválido.", { status: 400 });
  }

  const parsed = InputSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(mensajeDeFormulario(parsed.error), { status: 400 });
  }

  const input = parsed.data;

  if (input.end_date < input.start_date) {
    return new Response(
      "La fecha de fin debe ser igual o posterior a la fecha de inicio.",
      { status: 400 },
    );
  }

  const supabase = await createClient();

  // 3. Fetch athlete profile — coach ownership enforced by RLS + explicit check
  const { data: athlete, error: athleteError } = await supabase
    .from("athletes")
    .select(
      "id, first_name, last_name, weekly_hours_target, notes, coach_notes, coach_id",
    )
    .eq("id", input.athlete_id)
    .single();

  if (athleteError || !athlete) {
    return new Response("Atleta no encontrado.", { status: 404 });
  }

  if (athlete.coach_id !== user.id) {
    return new Response("No tienes permiso para acceder a este atleta.", {
      status: 403,
    });
  }

  // 3b. Resolve athlete context (level N + CTL) — shared with macro-pipeline
  const athleteContext = await resolveAthleteContext(supabase, input.athlete_id);

  // 4. Fetch previous periodizations (last 3 with methodology)
  const { data: previousPeriodizations } = await supabase
    .from("periodizations")
    .select("name, start_date, end_date, training_methodologies(code, name)")
    .eq("athlete_id", input.athlete_id)
    .order("start_date", { ascending: false })
    .limit(3);

  // 5. Fetch methodology detail
  const { data: methodology } = await supabase
    .from("training_methodologies")
    .select(
      "id, name, description_long, when_to_use, when_not_to_use",
    )
    .eq("code", input.methodology_code)
    .maybeSingle();

  // 6. Fetch phase guidance for this methodology
  const phaseGuidance = methodology?.id
    ? await supabase
        .from("methodology_phase_guidance")
        .select(
          "phase_code, phase_focus, tss_weekly_min, tss_weekly_max",
        )
        .eq("methodology_id", methodology.id)
    : null;

  // 7. Compute total weeks
  const totalWeeks = totalWeeksBetween(input.start_date, input.end_date);

  // 8. Build prompt
  const descLong =
    typeof methodology?.description_long === "string"
      ? methodology.description_long.slice(0, 500)
      : "";

  const whenToUse = Array.isArray(methodology?.when_to_use)
    ? (methodology.when_to_use as string[]).slice(0, 3)
    : [];
  const whenNotToUse = Array.isArray(methodology?.when_not_to_use)
    ? (methodology.when_not_to_use as string[]).slice(0, 3)
    : [];

  const guidanceRows = phaseGuidance?.data ?? [];

  const systemPrompt = `Eres un experto en periodización de entrenamiento de resistencia. Tu trabajo es REFINAR una estructura de mesociclos propuesta por reglas deterministas, ajustándola al atleta concreto.

REGLAS OBLIGATORIAS:
- La suma de semanas de todos los mesociclos refinados debe ser EXACTAMENTE ${totalWeeks} semanas.
- Cada start_date debe ser lunes (inicio de semana ISO).
- Si el atleta es principiante o sin historial, alarga la fase BASE.
- Si el atleta es avanzado con base sólida, puede acortar BASE y alargar BUILD.
- Si hay event_date, la última fase RACE debe terminar ese día (o el domingo anterior).
- Respeta las proporciones generales de la metodología (no reduzcas la fase Base de una metodología polarizada a menos del 40% del total, etc.).
- Cada fase mínimo 1 semana.
- Devuelve la lista refinada en orden cronológico.
- Responde en español.`;

  const prevLines =
    previousPeriodizations?.length
      ? previousPeriodizations
          .map(
            (p) =>
              `- ${p.name} (${p.start_date} → ${p.end_date}): ${(p.training_methodologies as { name?: string } | null)?.name ?? "sin metodología"}`,
          )
          .join("\n")
      : "Ninguna registrada";

  const guidanceSection = guidanceRows.length
    ? guidanceRows
        .map(
          (g) =>
            `- ${g.phase_code.toUpperCase()}: ${g.phase_focus} [TSS/sem: ${g.tss_weekly_min ?? "?"}–${g.tss_weekly_max ?? "?"}]`,
        )
        .join("\n")
    : "Sin guidance de fases disponible.";

  const proposalSection = input.initial_proposal
    .map(
      (m) =>
        `- ${m.phase_code} (${m.meta_phase}): ${m.start_date} → ${m.end_date} (${m.weeks} sem)`,
    )
    .join("\n");

  const coachNoteSection = input.coach_note
    ? `\n## Nota del entrenador sobre esta periodización\n${input.coach_note}\n`
    : "";

  const userPrompt = `## Atleta
- Nombre: ${athlete.first_name} ${athlete.last_name}
- Nivel: N${athleteContext.level_n}
- CTL actual: ${athleteContext.ctl_actual ?? "desconocido (sin carga suficiente para calcularlo)"}
- Horas/semana target: ${athlete.weekly_hours_target ?? "no especificadas"}
- Notas coach: ${athlete.coach_notes ?? "ninguna"}

## Plan
- Duración total: ${totalWeeks} semanas (${input.start_date} → ${input.end_date})
- Evento objetivo: ${input.target_event ?? "sin especificar"}
- Tipo de evento: ${input.event_type ?? "sin especificar"}
- Fecha del evento: ${input.event_date ?? "sin especificar"}${coachNoteSection}

## Periodizaciones previas del atleta
${prevLines}

## Metodología seleccionada: ${methodology?.name ?? input.methodology_code}
${descLong}...

USAR CUANDO:
${whenToUse.map((c) => `- ${c}`).join("\n") || "- (sin datos)"}

NO USAR CUANDO:
${whenNotToUse.map((c) => `- ${c}`).join("\n") || "- (sin datos)"}

## Guidance por fase
${guidanceSection}

## Propuesta inicial (reglas deterministas) — ${totalWeeks} semanas totales
${proposalSection}

Refina esta propuesta para este atleta concreto. Recuerda: la suma de semanas debe ser exactamente ${totalWeeks}.`;

  // 9. Call AI with 30s timeout
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  let aiOutput: z.infer<typeof OutputSchema>;
  try {
    const { object, usage } = await generateObject({
      model: modelFor("mesocycle_refinement"),
      schema: OutputSchema,
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: controller.signal,
    });
    aiOutput = object;
    await recordAiUsage({
      task: "mesocycle_refinement",
      usage,
      metadata: { athlete_id: input.athlete_id },
      // Cast: la interfaz mínima del helper no admite el cliente tipado.
      supabase: supabase,
      userId: user.id,
    });
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name: string }).name === "AbortError"
    ) {
      return new Response("La IA tardó demasiado. Inténtalo de nuevo.", {
        status: 504,
      });
    }
    console.error("[refine-mesocycles] generateObject error:", err);
    return new Response("Error generando refinamiento de IA.", { status: 502 });
  } finally {
    clearTimeout(timeout);
  }

  // 10. Auto-repair: ensure total week count matches exactly
  let refined = aiOutput.refined;
  try {
    refined = repairMesocycleWeeks(refined, totalWeeks);
  } catch (repairErr) {
    console.error("[refine-mesocycles] repair failed:", repairErr);
    return new Response(
      "La IA devolvió una estructura de semanas incompatible.",
      { status: 422 },
    );
  }

  return Response.json({ ...aiOutput, refined });
}
