/**
 * POST /api/ai/suggest-methodology: sugiere una metodología de entrenamiento para un
 * atleta y evento (código, razonamiento y horas semanales estimadas) con
 * `generateObjectGuarded`. Exporta el tipo `MethodologySuggestion`.
 *
 * Lo llama por fetch components/periodization/methodology-ai-suggestion.tsx (montado
 * en new-periodization-dialog.tsx).
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import { registrarError } from "@/lib/errores-registro";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { METHODOLOGY_CODES } from "@/lib/methodologies/queries";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const InputSchema = z.object({
  athlete_id: z.string().uuid(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD"),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD"),
  event_type: z.string().nullable(),
  event_date: z.string().nullable(),
  target_event: z.string().nullable(),
});

const SuggestionSchema = z.object({
  primary: z.object({
    methodology_code: z.enum(METHODOLOGY_CODES),
    rationale: z
      .string()
      .describe(
        "2-3 frases en español explicando por qué para este atleta y evento",
      ),
    weekly_hours_estimate: z
      .number()
      .describe("Horas semanales estimadas necesarias"),
  }),
  alternatives: z
    .array(
      z.object({
        methodology_code: z.enum(METHODOLOGY_CODES),
        rationale: z
          .string()
          .describe("1 frase corta del trade-off"),
      }),
    )
    .max(2)
    .describe("Hasta 2 alternativas con su razón"),
});

export type MethodologySuggestion = z.infer<typeof SuggestionSchema>;

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  // Auth
  const user = await requireUser();

  // Parse body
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

  // Validate dates: end must be >= start
  if (input.end_date < input.start_date) {
    return new Response(
      "La fecha de fin debe ser igual o posterior a la fecha de inicio.",
      { status: 400 },
    );
  }

  const supabase = await createClient();

  // 1. Fetch athlete profile — coach_id = user.id enforced by RLS + explicit check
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

  // 2. Fetch methodologies with full context
  const { data: methodologies } = await supabase
    .from("training_methodologies")
    .select(
      "code, name, description_long, when_to_use, when_not_to_use",
    )
    .order("display_order");

  // 3. Fetch previous periodizations of this athlete
  const { data: previousPeriodizations } = await supabase
    .from("periodizations")
    .select(
      "name, start_date, end_date, training_methodologies(code, name)",
    )
    .eq("athlete_id", input.athlete_id)
    .order("start_date", { ascending: false })
    .limit(5);

  // 4. Compute total weeks
  const startMs = new Date(input.start_date).getTime();
  const endMs = new Date(input.end_date).getTime();
  const weeks = Math.round((endMs - startMs) / (7 * 24 * 60 * 60 * 1000));

  // 5. Build prompts
  const systemPrompt = `Eres un experto en periodización de entrenamiento de resistencia. Tu trabajo es recomendar la metodología más adecuada para un atleta dado un perfil, evento objetivo y duración del plan.

REGLAS:
- Lee CON ATENCIÓN los criterios "when_to_use" y "when_not_to_use" de cada metodología.
- Considera la duración del plan (semanas), el tipo de evento, las horas semanales disponibles, y el historial del atleta.
- Si el atleta usó una metodología recientemente y no progresó, sugiere variar.
- Si el atleta es principiante (pocas horas semanales, sin historial), prioriza Lineal Matveyev o Friel sobre Polarizada o Bloques.
- Da SIEMPRE 1 recomendación principal + 1-2 alternativas con trade-off claro.
- Razones cortas y específicas al atleta concreto, no genéricas.
- Responde en español.`;

  const userPrompt = `## Atleta
- Nombre: ${athlete.first_name} ${athlete.last_name}
- Horas semanales target: ${athlete.weekly_hours_target ?? "no especificadas"}
- Notas del coach: ${athlete.coach_notes ?? "ninguna"}

## Plan
- Duración: ${weeks} semanas (del ${input.start_date} al ${input.end_date})
- Evento objetivo: ${input.target_event ?? "sin especificar"}
- Tipo: ${input.event_type ?? "sin especificar"}
- Fecha del evento: ${input.event_date ?? "sin especificar"}

## Periodizaciones anteriores de este atleta
${
    previousPeriodizations?.length
      ? previousPeriodizations
          .map(
            (p) =>
              `- ${p.name} (${p.start_date} a ${p.end_date}): ${(p.training_methodologies as { name?: string } | null)?.name ?? "sin metodología"}`,
          )
          .join("\n")
      : "Ninguna registrada"
  }

## Catálogo de metodologías disponibles
${
    methodologies
      ?.map((m) => {
        const whenToUse = Array.isArray(m.when_to_use) ? m.when_to_use : [];
        const whenNotToUse = Array.isArray(m.when_not_to_use)
          ? m.when_not_to_use
          : [];
        const desc =
          typeof m.description_long === "string"
            ? m.description_long.slice(0, 300)
            : "";
        return `
### ${m.name} (code: ${m.code})
${desc}...
USAR CUANDO:
${whenToUse
  .slice(0, 3)
  .map((c: string) => `- ${c}`)
  .join("\n")}
NO USAR CUANDO:
${whenNotToUse
  .slice(0, 3)
  .map((c: string) => `- ${c}`)
  .join("\n")}`;
      })
      .join("\n") ?? "No hay metodologías disponibles."
  }

Recomienda la metodología principal + hasta 2 alternativas para este atleta concreto. Sé específico, no genérico.`;

  // 6. Generate suggestion
  // generateObjectGuarded (no generateObject crudo, audit motores-duplicados
  // 2026-08-11): antes sin guarda — un cuelgue aquí dejaba la petición sin
  // responder nunca; ahora el timeout produce un error (y desde hoy, un 502
  // con su frase) en vez de colgar el request indefinidamente.
  //
  // Y el try/catch, porque hasta hoy NO lo había: un fallo del modelo —la
  // cuenta sin saldo, el presupuesto de tiempo agotado— salía como el 500 de
  // Next, y el entrenador leía «Internal Server Error», en inglés, debajo del
  // selector de metodología. Ahora pasa por la puerta única, que además lo
  // anota. Aquí no hace falta distinguir el abort como en `propose-progression`
  // y `refine-mesocycles`: esos montan su propio AbortController y reciben un
  // `AbortError`, mientras que `generateObjectGuarded` convierte el suyo en un
  // Error con el texto del presupuesto, que la puerta ya reconoce como «la IA
  // ha tardado demasiado».
  let sugerencia: MethodologySuggestion;
  try {
    const { object, usage } = await generateObjectGuarded({
      model: modelFor("methodology_suggestion"),
      schema: SuggestionSchema,
      system: systemPrompt,
      prompt: userPrompt,
    });
    sugerencia = object;

    await recordAiUsage({
      task: "methodology_suggestion",
      usage,
      metadata: { athlete_id: input.athlete_id },
      // Cast: la interfaz mínima del helper no admite el cliente tipado.
      supabase: supabase,
      userId: user.id,
    });
  } catch (err: unknown) {
    const { mensaje } = registrarError("ai.suggest_methodology", err, {
      queIntentaba: "No he podido sugerirte una metodología",
      userId: user.id,
      contexto: { athlete_id: input.athlete_id },
    });
    return Response.json({ error: "ia", message: mensaje }, { status: 502 });
  }

  // Fallback safety: if primary code is somehow invalid, replace it
  const validCodes = new Set<string>(METHODOLOGY_CODES);
  if (!validCodes.has(sugerencia.primary.methodology_code)) {
    sugerencia.primary.methodology_code = "polarized_80_20";
  }

  return Response.json(sugerencia);
}
