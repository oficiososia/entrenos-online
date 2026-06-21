"use server";

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
} from "@/lib/library/catalog-scaffold";
import {
  generateColumnProposal,
  generateLadderProposal,
  type ColumnProposal,
  type LadderProposal,
} from "@/lib/ai/catalog-generators";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const ZONE_CODES = SCAFFOLD_ZONE_CODES as readonly string[];
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [
  string,
  ...string[],
];

function isAbort(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name: string }).name === "AbortError"
  );
}

/* -------------------------------------------------------------------------- */
/* Columna (escalado por nivel N1..N10)                                       */
/* -------------------------------------------------------------------------- */

const columnInputSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
  max_text: z.string().trim().min(1).max(4000),
});

export type ProposeCatalogColumnInput = z.input<typeof columnInputSchema>;

export async function proposeCatalogColumn(
  input: ProposeCatalogColumnInput,
): Promise<ActionResult<ColumnProposal>> {
  await requireUser();

  const parsed = columnInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = await createClient();
  try {
    const data = await generateColumnProposal(supabase, parsed.data);
    return { ok: true, data };
  } catch (err) {
    if (isAbort(err)) return { ok: false, error: "La IA tardó demasiado. Inténtalo de nuevo." };
    console.error("[proposeCatalogColumn] error:", err);
    return { ok: false, error: "Error generando la propuesta de columna." };
  }
}

/* -------------------------------------------------------------------------- */
/* Escalera (peldaños fraccionado→continuo)                                   */
/* -------------------------------------------------------------------------- */

const ladderInputSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
  level_n: z.number().int().min(1).max(10),
  target_text: z.string().trim().min(1).max(4000),
  count: z.number().int().min(2).max(12).optional(),
});

export type ProposeCatalogLadderInput = z.input<typeof ladderInputSchema>;

export async function proposeCatalogLadder(
  input: ProposeCatalogLadderInput,
): Promise<ActionResult<LadderProposal>> {
  await requireUser();

  const parsed = ladderInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = await createClient();
  try {
    const data = await generateLadderProposal(supabase, parsed.data);
    return { ok: true, data };
  } catch (err) {
    if (isAbort(err)) return { ok: false, error: "La IA tardó demasiado. Inténtalo de nuevo." };
    console.error("[proposeCatalogLadder] error:", err);
    return { ok: false, error: "Error generando la escalera de peldaños." };
  }
}
