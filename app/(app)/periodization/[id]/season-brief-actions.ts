"use server";

/**
 * season-brief-actions.ts — server action de "Cuéntame la temporada"
 * (components/periodization/season-brief-card.tsx, arriba del paso
 * /periodization/[id]/objetivos).
 *
 * `interpretSeasonBrief` recibe el RELATO del coach, resuelve el CONTEXTO REAL
 * del plan desde BD (bloques existentes con orden/fase/fechas/semanas + modo/
 * limitador/frase/disciplinas actuales, metodología, evento objetivo y su
 * distancia) y llama al LLM con salida estructurada (generateObject + zod,
 * modelo vía modelFor — mismo idioma que extractDraftPatch en
 * conversational-actions.ts e interpretPeriodObjective en lib/ai/tools.ts).
 * La salida se SANEA contra los bloques reales (lib/ai/season-brief.ts) y se
 * devuelve como DIFF actual → propuesto.
 *
 * AQUÍ NO SE ESCRIBE NADA (propone-no-pisa): al aceptar, la UI llama a
 * `saveBlockIntents` (mesocycle-mode-actions.ts), la MISMA action con la que
 * guarda la pantalla de objetivos — un solo recompute + un solo re-render de
 * la foto, con sus guards (inversa, migraciones sin aplicar) incluidos.
 *
 * Sin registro en ai_usage A PROPÓSITO: imita a sus hermanas de extracción
 * estructurada (extractDraftPatch, interpretPeriodObjective), que tampoco lo
 * hacen — hoy ai_usage solo lo escriben las tools del chat (lib/ai/tools.ts).
 * Tampoco hay retry-on-mismatch: las hermanas hacen un intento + error honesto.
 */

import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { z } from "zod";

import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import { mensajeDeFormulario } from "@/lib/errores";
import { modelFor } from "@/lib/ai/model-config";
import {
  SEASON_BRIEF_MAX_LENGTH,
  SEASON_BRIEF_MIN_LENGTH,
  buildSeasonBriefSystemPrompt,
  buildSeasonBriefUserPrompt,
  sanitizeSeasonBriefOutput,
  seasonBriefLlmSchema,
  type SeasonBriefPlanContext,
  type SeasonBriefProposal,
} from "@/lib/ai/season-brief";
import { selectPlanTargetEvent } from "@/lib/periodization/resolve-target-event";
import { mesocycleWeeks } from "@/lib/periodization/mesocycle-duration";
import {
  fetchBlockDisciplineIntents,
  fetchMesocyclesForModePicker,
} from "./mesocycle-mode-actions";

const UUID = z.string().uuid({ message: "ID inválido." });

const briefSchema = z
  .string()
  .trim()
  .min(SEASON_BRIEF_MIN_LENGTH, {
    message: "Cuéntame un poco más: el relato es demasiado corto para traducirlo.",
  })
  .max(SEASON_BRIEF_MAX_LENGTH, {
    message: `El relato no puede superar los ${SEASON_BRIEF_MAX_LENGTH} caracteres.`,
  });

export type InterpretSeasonBriefResult =
  | { ok: true; proposal: SeasonBriefProposal }
  | { ok: false; error: string };

/**
 * Traduce el relato de temporada del coach a una PROPUESTA sobre los bloques
 * existentes del plan. Solo lee (BD + LLM); nunca lanza al cliente — ante
 * cualquier error devuelve `{ ok: false, error }` legible.
 */
export async function interpretSeasonBrief(input: {
  periodizationId: string;
  brief: string;
}): Promise<InterpretSeasonBriefResult> {
  const user = await requireCoach();

  const idCheck = UUID.safeParse(input.periodizationId);
  if (!idCheck.success) return { ok: false, error: mensajeDeFormulario(idCheck.error) };
  const briefCheck = briefSchema.safeParse(input.brief);
  if (!briefCheck.success) {
    return { ok: false, error: briefCheck.error.issues[0]?.message ?? "Relato no válido." };
  }
  const periodizationId = idCheck.data;

  const supabase = await createClient();

  // --- Plan + metodología (nombre legible, no el id) ---
  const { data: perioRow, error: perioErr } = await supabase
    .from("periodizations")
    .select("id, name, start_date, end_date, athlete_id, training_methodologies ( name )")
    .eq("id", periodizationId)
    .maybeSingle();
  if (perioErr || !perioRow) {
    if (perioErr) console.error("[interpretSeasonBrief] periodizations", perioErr);
    return { ok: false, error: "Periodización no encontrada." };
  }
  const perio = perioRow as unknown as {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    athlete_id: string;
    training_methodologies: { name: string | null } | null;
  };

  // --- Bloques existentes + intención por disciplina, con las MISMAS lecturas
  // que la pantalla de objetivos (reutilizadas, no duplicadas) ---
  const [mesocycles, intentsByMesocycle] = await Promise.all([
    fetchMesocyclesForModePicker(periodizationId),
    fetchBlockDisciplineIntents(periodizationId),
  ]);
  if (mesocycles.length === 0) {
    return {
      ok: false,
      error:
        "Este plan aún no tiene mesociclos: genera la estructura (macro/meso) antes de contar la temporada.",
    };
  }

  // --- Evento objetivo del plan (misma selección determinista que el motor:
  // selectPlanTargetEvent, no evs[0]) ---
  // Las carreras que CUENTAN para el atleta (las de su grupo ∪ las suyas).
  const { data: eventRows, error: eventsErr } = await leerObjetivosEfectivos(
    supabase,
    perio.athlete_id,
    "name, distance, event_date, periodization_id",
  );
  if (eventsErr) console.error("[interpretSeasonBrief] athlete_goal_events", eventsErr);
  const events = (eventRows ?? []) as Array<{
    name: string | null;
    distance: string | null;
    event_date: string | null;
    periodization_id: string | null;
  }>;
  const targetEvent = selectPlanTargetEvent(
    events,
    periodizationId,
    perio.start_date,
    perio.end_date,
  );

  const ctx: SeasonBriefPlanContext = {
    planName: perio.name,
    planStartDate: perio.start_date,
    planEndDate: perio.end_date,
    methodologyName: perio.training_methodologies?.name ?? null,
    eventName: targetEvent?.name ?? null,
    eventDate: targetEvent?.event_date ?? null,
    eventDistance: targetEvent?.distance ?? null,
    blocks: mesocycles.map((m, i) => ({
      mesocycleId: m.id,
      blockIndex: i + 1,
      phaseName: m.phase_name,
      startDate: m.start_date,
      endDate: m.end_date,
      // `mesocycleWeeks` y NO `weeksBetween`: la duración de UN bloque tiene
      // fuente única (mesocycle-duration.ts) y es la que ven los editores de
      // estructura. `weeksBetween` es inclusivo y sobrecuenta en 1 los bloques
      // con frontera compartida (nuevo.start = anterior.end), que es justo lo
      // que crea «Añadir mesociclo» — el coach leía «4 sem» en pantalla y al
      // LLM le llegaba «5».
      // (`?? 1`: sin fechas parseables no hay duración; 1 es el mínimo que ya
      // devuelve `mesocycleWeeks` para un bloque de span cero.)
      weeks: mesocycleWeeks(m.start_date, m.end_date) ?? 1,
      currentMode: m.coach_block_mode,
      currentLimiter: m.coach_limiter_discipline,
      currentObjective: m.coach_block_objective,
      currentDisciplines: intentsByMesocycle[m.id] ?? [],
    })),
  };

  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  try {
    // generateObjectGuarded (no generateObject crudo, audit motores-duplicados
    // 2026-08-11): antes sin guarda — podía colgarse para siempre en vez de
    // caer en el catch de abajo (que ya sabe devolver el error honesto).
    const { object } = await generateObjectGuarded({
      // gpt-5-mini: structured output con constraints acotados (mismo criterio
      // que conversational_draft_extraction / period_objective_interpretation).
      model: modelFor("season_brief_interpretation"),
      schema: seasonBriefLlmSchema,
      schemaName: "SeasonBriefInterpretation",
      schemaDescription:
        "Propuesta estructurada sobre los bloques EXISTENTES de un plan a partir del relato de temporada del entrenador: por bloque (block_index 1..N) modo, punto débil, frase de objetivo y disciplinas con énfasis/banda; más actos detectados, conceptos sin campo propio y resumen.",
      system: buildSeasonBriefSystemPrompt(ctx),
      prompt: buildSeasonBriefUserPrompt(ctx, briefCheck.data),
    });

    return { ok: true, proposal: sanitizeSeasonBriefOutput(object, ctx) };
  } catch (err) {
    console.error("[interpretSeasonBrief] generateObject", err);
    return {
      ok: false,
      error: "No hemos podido interpretar el relato con la IA. Inténtalo de nuevo.",
    };
  }
}
