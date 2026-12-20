/**
 * LA FIRMA DE UNA PIEZA (calentamiento, suave entre bloques, vuelta a la calma)
 * — fase 6 del rediseño, 20-dic. Es la firma de los peldaños (`firmaExacta`)
 * aplicada a la pieza entera (sus partes unidas en orden), leída en Z1: dos
 * maneras de escribir la misma pieza firman igual, cualquier cambio de dosis
 * firma distinto. Con ella, guardar una pieza que ya existe REUSA la suya.
 *
 * `buscarPiezaPorFirma` lee la base: la suya o una compartida (sin dueño) del
 * mismo deporte y tipo. Sin la migración 20261220130000 (columna `firma`) dice
 * `disponible: false` y quien guarda sigue como siempre (crea una nueva).
 *
 * Lo llama `app/(app)/library/warmup-save-actions.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { firmaExacta } from "@/lib/library/firma-exacta";
import type { DisciplineCode } from "@/lib/workouts/parser";

/** La zona en que se lee una pieza sin zona escrita: las piezas son suaves. */
const ZONA_DE_LAS_PIEZAS = "Z1";

export function firmaDePieza(partes: readonly string[], disciplina: DisciplineCode): string | null {
  const texto = partes.map((p) => p.trim()).filter(Boolean).join(" + ");
  if (!texto) return null;
  return firmaExacta(texto, disciplina, ZONA_DE_LAS_PIEZAS).slice(0, 2000) || null;
}

export type PiezaPorFirma = { disponible: false } | { disponible: true; id: string | null };

// Sin la columna: 42703 (Postgres) o PGRST204 (la caché de PostgREST).
const SIN_COLUMNA = new Set(["42703", "PGRST204"]);

export async function buscarPiezaPorFirma(
  // Cliente sin tipar: `firma` aún no está en `database.types.ts` (migración sin aplicar).
  supabase: SupabaseClient,
  q: { firma: string; disciplineId: number; pieceKind: string; userId: string },
): Promise<PiezaPorFirma> {
  const { data, error } = await supabase
    .from("workout_sessions")
    .select("id, owner_user_id")
    .eq("firma", q.firma)
    .eq("discipline_id", q.disciplineId)
    .eq("piece_kind", q.pieceKind)
    .or(`owner_user_id.eq.${q.userId},owner_user_id.is.null`)
    .limit(5);
  if (error) {
    if (!SIN_COLUMNA.has(error.code ?? "")) console.error("[buscarPiezaPorFirma]", error.message);
    return { disponible: false };
  }
  const filas = (data ?? []) as Array<{ id: string; owner_user_id: string | null }>;
  // La suya antes que la compartida.
  const mejor = filas.find((f) => f.owner_user_id === q.userId) ?? filas[0] ?? null;
  return { disponible: true, id: mejor?.id ?? null };
}
