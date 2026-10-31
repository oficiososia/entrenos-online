"use server";

/**
 * compose-mesocycle-actions.ts — FASE 2: acepta una propuesta Modo B de
 * `compose_mesocycle` (ver lib/periodization/compose-mesocycle.ts) y la
 * materializa (lib/periodization/materialize-composed-mesocycle.ts).
 *
 * Mismo patrón que el resto de propuestas Modo B de este directorio
 * (setPeriodizationInverse en foto-actions.ts, acceptPeriodObjective en
 * period-objective-actions.ts): la propuesta completa viaja desde la card de
 * chat hasta esta action (NO se relee de ai_plan_proposals ni se vuelve a
 * llamar al modelo), se valida con zod, se persiste, y se revalida la página.
 *
 * Esta vía es ADITIVA: añade UN mesociclo con zone-targets marcados
 * is_manual_override, sin reemplazar el macrociclo. (Nació junto a
 * macro_materialize/acceptAiProposal del asistente de fases, que reemplazaba el
 * macro entero; ese camino se retiró en `ce08a82`/`b4aa91a`, 20-21 ago 2026.)
 * Para que el bloque compuesto salga COMPLETO en la Foto (zonas-override +
 * horas por disciplina), tras materializar se llama a `seedPlanVolumeCore` de
 * forma NO FATAL: si falla, sólo se avisa en warnings — nunca bloquea el
 * accept.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mensajeDeFormulario } from "@/lib/errores";
import {
  materializeComposedMesocycle,
  type MaterializeComposedMesocycleOptions,
} from "@/lib/periodization/materialize-composed-mesocycle";
import { seedPlanVolumeCore } from "@/lib/periodization/seed-plan-volume-core";
import type { ComposeMesocycleResult } from "@/lib/periodization/compose-mesocycle";
import { exigirFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";

/* -------------------------------------------------------------------------- */
/* Schemas — espejo zod del ComposeMesocycleResult                            */
/* -------------------------------------------------------------------------- */

const UUID = z.string().uuid({ message: "ID inválido." });

const MICROCYCLE_TYPES = ["AJUSTE", "CARGA", "REC", "IMPACTO", "RECU"] as const;
const microcycleTypeSchema = z.enum(MICROCYCLE_TYPES);

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha inválida.");

const zoneTargetsSchema = z.record(
  z.string().regex(/^Z[1-8]$/u, "Código de zona inválido."),
  z.number().min(0).max(100),
);

const composedWeekProposalSchema = z.object({
  week_index: z.number().int().positive(),
  week_start: isoDateSchema,
  type: microcycleTypeSchema,
  is_deload: z.boolean(),
  load_factor: z.number().positive(),
  targets: zoneTargetsSchema.nullable(),
});

const composeMesocycleResultSchema = z.object({
  periodization_id: UUID,
  phase_code: z.string().min(1),
  plan_phase: z.enum([
    "base",
    "build",
    "peak",
    "taper",
    "maintenance",
    "transition",
  ]),
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  weeks: z.number().int().nonnegative(),
  mode: z.enum(["single_peak", "tiled"]),
  proposed: z
    .array(composedWeekProposalSchema)
    .min(1, "La propuesta no tiene semanas."),
  rationale: z.string().nullable(),
});

const acceptOptionsSchema = z
  .object({
    orderIndex: z.number().int().nonnegative().optional(),
    loadingPattern: z.string().nullable().optional(),
    methodologyId: z.string().uuid().nullable().optional(),
  })
  .optional();

/* -------------------------------------------------------------------------- */
/* acceptComposedMesocycle                                                    */
/* -------------------------------------------------------------------------- */

export type AcceptComposedMesocycleResult =
  | {
      ok: true;
      mesocycleId: string;
      microcycleIds: string[];
      warnings: string[];
    }
  | { ok: false; error: string };

/**
 * Resuelve la metodología del atleta desde la periodización, para el FALLBACK
 * de zonas (semanas sin `targets`). Best-effort: si no se puede, se devuelve
 * null y el materializador avisará en warnings (no es fatal). Con el compose de
 * main —que SIEMPRE puebla zonas— este fallback casi nunca se dispara.
 */
async function resolveMethodologyId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  periodizationId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("periodizations")
    .select("methodology_id")
    .eq("id", periodizationId)
    .maybeSingle();
  return (data as { methodology_id: string | null } | null)?.methodology_id ?? null;
}

/**
 * Acepta la propuesta Modo B de `compose_mesocycle`: valida el payload que
 * trajo la card (sin volver a llamar al modelo — igual que
 * setPeriodizationInverse/acceptPeriodObjective) y materializa el mesociclo +
 * microciclos + targets de zona. Después siembra las horas del bloque
 * (seedPlanVolumeCore, no fatal) para que salga completo en la Foto.
 */
export async function acceptComposedMesocycle(
  proposal: ComposeMesocycleResult,
  options?: MaterializeComposedMesocycleOptions,
): Promise<AcceptComposedMesocycleResult> {
  const { id: coachId } = await requireCoach();
  // Crea un BLOQUE con sus semanas por fuera del mapa de temporada: solo con
  // «Objetivos de los bloques» encendida (su «¿Te falta un bloque?»). La
  // tarjeta del copiloto —también las viejas del historial— llega aquí sin
  // pasar por esa pantalla.
  const enReserva = await exigirFuncionEnReserva("objetivos_bloques");
  if (enReserva) return { ok: false, error: enReserva };

  const parsedProposal = composeMesocycleResultSchema.safeParse(proposal);
  if (!parsedProposal.success) {
    return { ok: false, error: mensajeDeFormulario(parsedProposal.error) };
  }
  const parsedOptions = acceptOptionsSchema.safeParse(options);
  if (!parsedOptions.success) {
    return { ok: false, error: mensajeDeFormulario(parsedOptions.error) };
  }

  const supabase = await createClient();
  const periodizationId = parsedProposal.data.periodization_id;

  // Resuelve methodologyId server-side si la card no lo trajo (la card no lo
  // conoce; el compose tool es agnóstico del atleta). Best-effort.
  const opts = { ...(parsedOptions.data ?? {}) };
  if (opts.methodologyId == null) {
    opts.methodologyId = await resolveMethodologyId(supabase, periodizationId);
  }

  const result = await materializeComposedMesocycle(
    supabase,
    coachId,
    parsedProposal.data as ComposeMesocycleResult,
    opts,
  );

  if (!result.ok) return result;

  const warnings = [...result.warnings];

  // Coexistencia (spec §5): sembrar las horas por disciplina del bloque nuevo
  // para que aparezca completo en la Foto (zonas-override + horas). No fatal:
  // un fallo aquí sólo deja el bloque sin horas hasta que se rellene, nunca
  // invalida el mesociclo ya creado. Mismo helper que acceptAiProposal (macro).
  try {
    const seed = await seedPlanVolumeCore(supabase, periodizationId, coachId);
    if (!seed.ok) {
      warnings.push(`Horas por disciplina no sembradas: ${seed.error}`);
    }
  } catch (err) {
    warnings.push(
      `Horas por disciplina no sembradas: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  revalidatePath(`/periodization/${periodizationId}`, "page");
  revalidatePath(`/periodization`);

  return {
    ok: true,
    mesocycleId: result.mesocycle_id,
    microcycleIds: result.microcycle_ids,
    warnings,
  };
}
