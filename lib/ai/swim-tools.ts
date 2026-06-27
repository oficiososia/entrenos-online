import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { stringifyStructure } from "@/lib/workouts/stringify";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  SWIM_STROKES,
  SWIM_EQUIPMENT,
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import {
  generateSwimSession,
  generateSwimVariation,
  type SwimGenParams,
} from "@/lib/ai/swim-generator";

const objectiveEnum = z.enum([
  "mantenimiento",
  "desarrollo_activar",
  "desarrollo_habilidad",
  "desarrollo_progresion",
  "desarrollo_generico",
]);

/* -------------------------------------------------------------------------- */
/* Tool: generate_swim_session                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Generador de sesiones de natación estilo OpenSwim: objetivo + parámetros →
 * sesión completa y VARIADA (calentamiento + técnica + serie principal + vuelta
 * a la calma), con estilo/modo/material estructurados. NO persiste: devuelve una
 * propuesta para que el coach la revise/edite/guarde.
 */
export const generateSwimSessionTool = tool({
  description:
    "Genera una SESIÓN COMPLETA y VARIADA de natación (estilo OpenSwim): a partir de un objetivo + zona + nivel produce calentamiento, técnica, serie principal y vuelta a la calma, variando estilo (crol/espalda/braza/mariposa/estilos), modo (nado/patada/brazada/técnica) y material (palas, pull-buoy, aletas, tabla...). Úsala cuando el coach quiera CREAR un entreno de natación nuevo y diferente, no buscar uno existente. Para evitar repetir, pásale en avoid_signatures las firmas (main_signature) de sesiones anteriores. NO persiste: es una propuesta editable.",
  inputSchema: z.object({
    objective_code: objectiveEnum.describe("Objetivo/foco de la sesión."),
    zone_code: z
      .string()
      .regex(/^Z[1-8]$/)
      .describe("Zona principal de la serie main (Z2..Z7 normalmente)."),
    level_n: z.number().int().min(1).max(10).describe("Nivel del atleta N1..N10."),
    pool_length_m: z
      .union([z.literal(25), z.literal(50)])
      .optional()
      .describe("Longitud de piscina (25 o 50). Default 25."),
    total_volume_m: z
      .number()
      .int()
      .min(400)
      .max(12000)
      .optional()
      .describe("Volumen total objetivo en metros. Si se omite, se deriva del nivel."),
    equipment_available: z
      .array(z.enum(SWIM_EQUIPMENT))
      .optional()
      .describe("Material disponible. Si se da, la IA NO usará material fuera de la lista."),
    stroke_focus: z
      .enum(SWIM_STROKES)
      .optional()
      .describe("Énfasis de estilo, si el coach quiere centrar la sesión."),
    include_warmup: z.boolean().optional().describe("Incluir calentamiento (default sí)."),
    include_cooldown: z.boolean().optional().describe("Incluir vuelta a la calma (default sí)."),
    avoid_signatures: z
      .array(z.string())
      .optional()
      .describe("Firmas de mains recientes a evitar (variedad)."),
    notes: z.string().max(500).optional().describe("Instrucciones libres del coach."),
  }),
  execute: async (input) => {
    const supabase = await createClient();
    const params: SwimGenParams = {
      objective_code: input.objective_code,
      zone_code: input.zone_code,
      level_n: input.level_n,
      pool_length_m: input.pool_length_m,
      total_volume_m: input.total_volume_m,
      equipment_available: input.equipment_available,
      stroke_focus: input.stroke_focus,
      include_warmup: input.include_warmup,
      include_cooldown: input.include_cooldown,
      avoid_signatures: input.avoid_signatures,
      notes: input.notes,
    };

    let proposal;
    try {
      proposal = await generateSwimSession(supabase, params);
    } catch (err) {
      return {
        error: `No hemos podido generar la sesión de natación: ${
          err instanceof Error ? err.message : "desconocido"
        }`,
      };
    }

    const proposed_text = stringifyStructure(proposal.structure, "natacion");

    return {
      persisted: false,
      discipline: "natacion",
      pool_length_m: proposal.structure.pool_length_m ?? 25,
      proposed_structure: proposal.structure,
      proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      main_zone_volume_m: proposal.main_zone_volume_m,
      main_signature: proposal.main_signature,
      examples_used: proposal.examples_used,
      warnings: proposal.warnings,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: vary_swim_session                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Carga la estructura de un entreno de natación (fuente de verdad:
 * workouts.structure; si no, parsea la descripción al vuelo).
 */
async function loadSwimWorkout(
  workoutId: number,
): Promise<
  | { ok: true; structure: WorkoutStructure; description: string }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("workouts")
    .select(
      "id, description, structure, workout_blocks ( disciplines ( code ) )",
    )
    .eq("id", workoutId)
    .maybeSingle();

  if (!data) return { ok: false, error: "Entreno no encontrado." };

  const disc =
    (data.workout_blocks as unknown as { disciplines: { code: string } | null } | null)
      ?.disciplines?.code ?? null;
  if (disc !== "natacion") {
    return { ok: false, error: `El entreno #${workoutId} no es de natación (${disc ?? "?"}).` };
  }

  if (isValidStructure(data.structure)) {
    return { ok: true, structure: data.structure, description: data.description };
  }
  // Fallback: parsear la descripción.
  const parsed = parseWorkoutDescription(data.description, "natacion");
  if (parsed.structure && isValidStructure(parsed.structure)) {
    return { ok: true, structure: parsed.structure, description: data.description };
  }
  return {
    ok: false,
    error: "El entreno no tiene estructura parseable; estructúralo primero.",
  };
}

/**
 * Variación por FOCO: coge un entreno de natación, PRESERVA su serie principal
 * (zona + volumen) y genera el trabajo correctivo alrededor para atacar una
 * debilidad concreta. NO persiste: propuesta editable.
 */
export const varySwimSessionTool = tool({
  description:
    "Crea una VARIACIÓN de un entreno de natación EXISTENTE para corregir una debilidad concreta del nadador (p.ej. 'arrastra las piernas' → más patada con tabla; 'mala posición' → pull-buoy/snorkel). PRESERVA la serie principal (misma zona y volumen) y añade alrededor el trabajo correctivo (calentamiento, técnica, patada/brazada). Úsala cuando el coach selecciona un entreno y pide trabajarlo enfocado a algo. NO persiste: es una propuesta.",
  inputSchema: z.object({
    workout_id: z.number().int().positive().describe("ID del entreno de natación base."),
    focus: z
      .string()
      .min(3)
      .describe("Debilidad/foco a trabajar (p.ej. 'arrastra las piernas', 'respiración', 'mala posición')."),
    level_n: z.number().int().min(1).max(10).optional(),
    pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
    equipment_available: z.array(z.enum(SWIM_EQUIPMENT)).optional(),
  }),
  execute: async ({ workout_id, focus, level_n, pool_length_m, equipment_available }) => {
    const loaded = await loadSwimWorkout(workout_id);
    if (!loaded.ok) return { error: loaded.error };

    const supabase = await createClient();
    let proposal;
    try {
      proposal = await generateSwimVariation(supabase, {
        baseStructure: loaded.structure,
        baseDescription: loaded.description,
        focus,
        level_n,
        pool_length_m,
        equipment_available,
      });
    } catch (err) {
      return {
        error: `No hemos podido generar la variación: ${
          err instanceof Error ? err.message : "desconocido"
        }`,
      };
    }

    const proposed_text = stringifyStructure(proposal.structure, "natacion");

    return {
      persisted: false,
      discipline: "natacion",
      base_workout_id: workout_id,
      focus,
      preserved_main: proposal.preserved_main,
      proposed_structure: proposal.structure,
      proposed_text,
      segments: proposal.segments,
      rationale: proposal.rationale,
      total_volume_m: proposal.total_volume_m,
      examples_used: proposal.examples_used,
      warnings: proposal.warnings,
    };
  },
});

export const swimTools = {
  generate_swim_session: generateSwimSessionTool,
  vary_swim_session: varySwimSessionTool,
} as const;
