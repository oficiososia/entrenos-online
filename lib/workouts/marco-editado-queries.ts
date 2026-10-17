/**
 * marco-editado-queries.ts — GUARDAR el marco que él editó en «lo que se
 * copia» (`lib/workouts/marco-editado.ts`) en la fila del atleta
 * (`workout_assignments.marco_editado`) o en el hueco del grupo
 * (`group_plan_slots.marco_editado`).
 *
 * FAIL-SOFT con y sin la migración 20261017200000_marco_editado (el patrón de
 * `lib/periodization/mapa-temporada/casillas-queries.ts`): sin la columna
 * (42703 / PGRST204) la sesión queda puesta igual, sin el marco, y se
 * devuelve el aviso «falta aplicar un cambio» para que la pantalla lo diga.
 * Nunca lanza.
 *
 * Quién lo llama: «Poner» del pop-up del atleta
 * (`app/(app)/periodization/[id]/planificador-actions.ts`, `ponerSugerencia`);
 * el hueco del grupo y «Aplicar» detectan la columna con `faltaElMarcoEditado`
 * (`lib/grupos/plan-del-grupo-escritura.ts`, `lib/grupos/plan-del-grupo-queries.ts`),
 * y las lecturas de la fila del atleta
 * (`lib/periodization/asignaciones-de-semanas-queries.ts`). Cliente estructural.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import type { MarcoEditado } from "./marco-editado";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const COLUMNA_MARCO_EDITADO = "marco_editado";

export const MIGRACION_MARCO_EDITADO = "20261017200000_marco_editado";

export const MENSAJE_MARCO_PENDIENTE =
  `La sesión se ha puesto, pero sin lo que cambiaste en «lo que se copia» (lleva el marco calculado): falta aplicar un cambio en la base de datos (${MIGRACION_MARCO_EDITADO}).`;

type ErrorBD = { code?: string | null; message?: string | null } | null | undefined;

/** ¿Este error es «no existe `marco_editado`»? */
export function faltaElMarcoEditado(error: ErrorBD): boolean {
  if (!error || !isMissingColumnError({ code: error.code ?? "", message: error.message ?? "" })) return false;
  const m = error.message ?? "";
  return m === "" || m.includes(COLUMNA_MARCO_EDITADO);
}

export type MarcoGuardado = { ok: true; aviso: string | null } | { ok: false; error: string };

/** Guarda el marco en esa fila (nada si es `null`). */
export async function guardarMarcoEditado(
  supabase: SupabaseLike,
  tabla: "workout_assignments" | "group_plan_slots",
  id: string,
  marco: MarcoEditado | null,
): Promise<MarcoGuardado> {
  if (marco == null) return { ok: true, aviso: null };
  try {
    const { error } = await supabase.from(tabla).update({ [COLUMNA_MARCO_EDITADO]: marco }).eq("id", id);
    if (!error) return { ok: true, aviso: null };
    if (faltaElMarcoEditado(error)) return { ok: true, aviso: MENSAJE_MARCO_PENDIENTE };
    return { ok: false, error: `No se ha podido guardar lo que cambiaste en «lo que se copia»: ${error.message ?? "error"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se ha podido guardar lo que cambiaste en «lo que se copia»." };
  }
}
