"use server";

/**
 * IMPORTAR DE TRAININGPEAKS Y AUTOCOMPLETAR LA CUADRÍCULA — acciones finas.
 *
 * Dos acciones y una regla:
 *
 *   `previewImportedGrid`  — SOLO LECTURA. Lee lo que ya hay en la celda (para
 *                            usarlo como familia hermana) y devuelve la
 *                            propuesta. No escribe absolutamente nada.
 *   `saveApprovedCells`    — escribe EXACTAMENTE las casillas que él ha
 *                            marcado, ni una más.
 *
 * **Regla dura**: no se llama a `propagateFamily` desde aquí. Esa función BORRA
 * los peldaños derivados que caen fuera del índice del ancla, y el contenido de
 * esta cuadrícula es del entrenador. `setLadderCore` hace upsert por
 * `(block_id, variation_index)` y no borra nada — por eso es la vía elegida.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_LEVELS,
} from "@/lib/library/catalog-scaffold";
import { setLadderCore, readableSupabaseError } from "@/lib/library/catalog-cell-core";
import { buildGrid, type GridAnchor, type GridProposal } from "@/lib/workouts/grid-autofill";
import { parseTrainingPeaksPaste, type TPImportResult } from "@/lib/workouts/import-trainingpeaks";
import type { DisciplineCode } from "@/lib/workouts/parser";

export type ActionResult<T = void> = { ok: true; data?: T } | { ok: false; error: string };

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const ZONE_CODES = SCAFFOLD_ZONE_CODES as readonly string[];
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]];

const coordSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
});

const anchorSchema = z.object({
  level: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), { message: "Nivel fuera de rango" }),
  variation: z.number().int().min(1).max(12),
  description: z.string().trim().min(1).max(4000),
});

const previewSchema = coordSchema.extend({
  anchors: z.array(anchorSchema).min(1).max(12),
});

const saveSchema = coordSchema.extend({
  cells: z
    .array(
      z.object({
        level: z
          .number()
          .int()
          .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n)),
        variation: z.number().int().min(1).max(12),
        text: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(120),
});

export interface ImportPreviewData {
  proposal: GridProposal;
  /** Lo que ya había guardado en la celda: se enseña, no se propone. */
  existing: GridAnchor[];
  /** Nº de columnas hermanas que han servido de donante de pendiente. */
  siblingColumns: number;
}

/* -------------------------------------------------------------------------- */
/* Leer el pegado — puro, sin BD. Se expone como acción para no arrastrar el   */
/* parser al bundle del cliente.                                               */
/* -------------------------------------------------------------------------- */

export async function readTrainingPeaksPaste(input: {
  text: string;
  discipline_code?: DisciplineCode;
}): Promise<ActionResult<TPImportResult>> {
  await requireUser();
  const text = String(input.text ?? "");
  if (text.length > 200_000) return { ok: false, error: "El pegado es demasiado grande (máx. 200 KB)." };
  return { ok: true, data: parseTrainingPeaksPaste(text, { discipline: input.discipline_code }) };
}

/* -------------------------------------------------------------------------- */
/* Previsualizar la cuadrícula — SOLO LECTURA                                  */
/* -------------------------------------------------------------------------- */

export async function previewImportedGrid(
  input: z.input<typeof previewSchema>,
): Promise<ActionResult<ImportPreviewData>> {
  const user = await requireUser();
  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { discipline_code, zone_code, objective_code, anchors } = parsed.data;

  const supabase = await createClient();

  /* Lo que YA hay en esta celda, en todos sus niveles: es su contenido y es la
   * "familia hermana" con la que el motor compara. */
  const { data: rows, error } = await supabase
    .from("workout_blocks")
    .select(
      "level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(variation_index, description)",
    )
    .eq("disciplines.code", discipline_code)
    .eq("zones.code", zone_code)
    .eq("objectives.code", objective_code)
    .eq("owner_user_id", user.id);
  if (error) return { ok: false, error: readableSupabaseError(error.message) };

  const existing: GridAnchor[] = [];
  for (const b of (rows ?? []) as unknown as Array<{
    level_id: number;
    workouts: Array<{ variation_index: number | null; description: string | null }> | null;
  }>) {
    for (const w of b.workouts ?? []) {
      if (w.variation_index === null || !w.description) continue;
      existing.push({
        level: b.level_id,
        variation: w.variation_index,
        description: w.description,
        origin: "catalogo",
      });
    }
  }

  const importedAnchors: GridAnchor[] = anchors.map((a) => ({ ...a, origin: "importado" as const }));
  const anchorVariations = new Set(importedAnchors.map((a) => a.variation));
  // Una columna hermana solo sirve de donante si NO es una de las que él está
  // llenando ahora: si no, se estaría copiando la pendiente a sí misma.
  const siblings = existing.filter((e) => !anchorVariations.has(e.variation));
  const siblingColumns = new Set(siblings.map((s) => s.variation)).size;

  const variationsUsed = [...anchorVariations];
  const proposal = buildGrid(importedAnchors, {
    discipline: discipline_code,
    cellZone: zone_code,
    levels: { from: 1, to: 10 },
    variations: { from: Math.min(...variationsUsed), to: Math.max(...variationsUsed) },
    siblings,
  });

  return { ok: true, data: { proposal, existing, siblingColumns } };
}

/* -------------------------------------------------------------------------- */
/* Guardar SOLO lo aprobado                                                    */
/* -------------------------------------------------------------------------- */

export interface SaveApprovedResult {
  written: number;
  levels: number[];
  /** Casillas que no se pudieron escribir, con el motivo. */
  failed: Array<{ level: number; variation: number; error: string }>;
}

export async function saveApprovedCells(
  input: z.input<typeof saveSchema>,
): Promise<ActionResult<SaveApprovedResult>> {
  const user = await requireUser();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { discipline_code, zone_code, objective_code, cells } = parsed.data;

  const supabase = await createClient();

  const byLevel = new Map<number, Array<{ peldano: number; text: string }>>();
  for (const c of cells) {
    if (!byLevel.has(c.level)) byLevel.set(c.level, []);
    byLevel.get(c.level)!.push({ peldano: c.variation, text: c.text });
  }

  let written = 0;
  const failed: SaveApprovedResult["failed"] = [];
  for (const [level_n, peldanos] of [...byLevel].sort((a, b) => a[0] - b[0])) {
    const res = await setLadderCore(
      supabase,
      user.id,
      { discipline_code, zone_code, objective_code, level_n },
      peldanos,
      // `coach_approved`, NO `coach_authored`: esto es la importación de
      // TrainingPeaks. El texto lo trajo la máquina de su histórico y él ha
      // pulsado "aprobar" sobre una cuadrícula ya rellena. Lo revisó; no lo
      // escribió aquí. Colapsar las dos cosas en 'coach' es justo lo que hacía
      // que, un mes después, «lo aprobé con prisa» se leyera como «lo escribí yo».
      "coach_approved",
    );
    if (res.ok) written += res.data.count;
    else for (const p of peldanos) failed.push({ level: level_n, variation: p.peldano, error: res.error });
  }

  revalidatePath("/library");
  revalidatePath(`/library/celda/${discipline_code}/${zone_code}/${objective_code}`);

  if (written === 0) {
    return { ok: false, error: failed[0]?.error ?? "No se pudo guardar ninguna casilla." };
  }
  return { ok: true, data: { written, levels: [...byLevel.keys()].sort((a, b) => a - b), failed } };
}
