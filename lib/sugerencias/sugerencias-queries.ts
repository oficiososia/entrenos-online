/**
 * TEMPORAL — lee `nexo_sugerencias` para /sugerencias (QUITAR-SUGERENCIAS.md).
 * Con la sesión del entrenador: la RLS deja solo las de sus atletas.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { filaDeSugerencia, type FiltroDeTipo, type SugerenciaDeAtleta } from "./sugerencias";

export const MAX_FILAS = 500;

export type LecturaDeSugerencias =
  | { ok: true; filas: SugerenciaDeAtleta[] }
  | { ok: false; sinTabla: boolean };

export async function leerSugerenciasDeMisAtletas(
  supabase: SupabaseClient,
  filtro: FiltroDeTipo,
): Promise<LecturaDeSugerencias> {
  let q = supabase
    .from("nexo_sugerencias")
    .select("id, created_at, tipo, pantalla, texto, athletes(first_name, last_name)")
    .order("created_at", { ascending: false })
    .limit(MAX_FILAS);
  if (filtro !== "todas") q = q.eq("tipo", filtro);
  const { data, error } = await q;
  if (error) {
    const sinTabla = error.code === "PGRST205" || error.code === "42P01";
    if (!sinTabla) console.error("[sugerencias.leer]", error.code, error.message);
    return { ok: false, sinTabla };
  }
  return { ok: true, filas: ((data ?? []) as unknown as Record<string, unknown>[]).map(filaDeSugerencia) };
}
