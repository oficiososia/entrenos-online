/**
 * piscina-natacion-queries.ts — LEER y GUARDAR la piscina (25 o 50 m) de un
 * atleta (`athletes.pool_length_m`) o de un grupo
 * (`athlete_groups.pool_length_m`). El modelo, en `piscina-natacion.ts`.
 *
 * FAIL-SOFT con y sin la migración 20261017230000_piscina_natacion (el patrón
 * de `tecnica-natacion-queries.ts`): sin la columna (42703 / PGRST204) leer
 * devuelve `pendiente` —la ficha se pinta igual, con el aviso— y guardar
 * devuelve «falta aplicar un cambio» sin tocar nada. Nunca lanza.
 *
 * Quién lo llama: la ficha del atleta y la del grupo (y sus acciones),
 * «Pide un entreno» (`app/(app)/library/pedido-actions.ts`) y Swim Pro
 * (`lib/ai/swim-tools.ts`, `leerPiscinaDelTurno`). Cliente estructural.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { MIGRACION_PISCINA, leerPiscina, piscinaParaGuardar, type Piscina } from "./piscina-natacion";

export { MIGRACION_PISCINA };

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type TablaConPiscina = "athletes" | "athlete_groups";

export const COLUMNA_PISCINA = "pool_length_m";

export const MENSAJE_PISCINA_PENDIENTE =
  `No se ha guardado la piscina: falta aplicar un cambio en la base de datos (${MIGRACION_PISCINA}).`;

type ErrorBD = { code?: string | null; message?: string | null } | null | undefined;

/** ¿Este error es «no existe `pool_length_m`»? */
export function faltaLaPiscina(error: ErrorBD): boolean {
  if (!error || !isMissingColumnError({ code: error.code ?? "", message: error.message ?? "" })) return false;
  const m = error.message ?? "";
  return m === "" || m.includes(COLUMNA_PISCINA);
}

export type PiscinaLeida =
  | { estado: "ok"; piscina: Piscina | null }
  | { estado: "pendiente" }
  | { estado: "error"; mensaje: string };

/** Lee la piscina guardada de esa fila. */
export async function leerPiscinaNatacion(supabase: SupabaseLike, tabla: TablaConPiscina, id: string): Promise<PiscinaLeida> {
  try {
    const { data, error } = await supabase.from(tabla).select(COLUMNA_PISCINA).eq("id", id).maybeSingle();
    if (error) {
      if (faltaLaPiscina(error)) return { estado: "pendiente" };
      return { estado: "error", mensaje: error.message ?? "error" };
    }
    return { estado: "ok", piscina: leerPiscina((data as { pool_length_m?: unknown } | null)?.pool_length_m) };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "error" };
  }
}

export type PiscinaGuardada = { ok: true; piscina: Piscina | null } | { ok: false; error: string; pendiente?: boolean };

/** Guarda la piscina de esa fila (`null` ⇒ la borra). */
export async function guardarPiscinaNatacion(
  supabase: SupabaseLike,
  tabla: TablaConPiscina,
  id: string,
  entrada: unknown,
): Promise<PiscinaGuardada> {
  const v = piscinaParaGuardar(entrada);
  if (!v.ok) return v;
  try {
    const { data, error } = await supabase
      .from(tabla)
      .update({ [COLUMNA_PISCINA]: v.valor })
      .eq("id", id)
      .select("id");
    if (error) {
      if (faltaLaPiscina(error)) return { ok: false, error: MENSAJE_PISCINA_PENDIENTE, pendiente: true };
      return { ok: false, error: `No se ha podido guardar la piscina: ${error.message ?? "error"}` };
    }
    if (Array.isArray(data) && data.length === 0) {
      return { ok: false, error: tabla === "athletes" ? "No encuentro ese atleta." : "No encuentro ese grupo." };
    }
    return { ok: true, piscina: v.valor };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se ha podido guardar la piscina." };
  }
}

export interface PiscinaDelTurno {
  piscina: Piscina | null;
  /** Por qué no se pudo leer (sin la columna, error); `null` si se leyó. */
  aviso: string | null;
}

/**
 * La piscina guardada para el TURNO (Swim Pro, «Pide un entreno»): si es de un
 * GRUPO, la del grupo (sin herencia de sus atletas); si es de un ATLETA, la
 * suya. Sin ninguno, nada.
 */
export async function leerPiscinaDelTurno(
  supabase: SupabaseLike,
  turno: { athleteId?: string | null; groupId?: string | null },
): Promise<PiscinaDelTurno> {
  const tabla: TablaConPiscina | null = turno.groupId ? "athlete_groups" : turno.athleteId ? "athletes" : null;
  const id = turno.groupId ?? turno.athleteId ?? null;
  if (!tabla || !id) return { piscina: null, aviso: null };
  const leida = await leerPiscinaNatacion(supabase, tabla, id);
  if (leida.estado === "pendiente") {
    return { piscina: null, aviso: `No he podido leer la piscina guardada: falta aplicar ${MIGRACION_PISCINA}. Uso 25 m.` };
  }
  if (leida.estado === "error") return { piscina: null, aviso: `No he podido leer la piscina guardada (${leida.mensaje}). Uso 25 m.` };
  return { piscina: leida.piscina, aviso: null };
}
