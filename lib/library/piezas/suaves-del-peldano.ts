/**
 * LOS SUAVES ENTRE BLOQUES DE UN PELDAÑO, COMO PIEZAS (M16, 21-dic).
 *
 * Su decisión («Piezas A»): el suave entre los bloques de una serie es una
 * PIEZA, como el calentamiento y la vuelta a la calma: un `workout_sessions`
 * con `piece_kind = 'suave'` y su firma (`firma-de-pieza.ts`), compartido por
 * todos los peldaños que lo llevan igual. El hueco de cada peldaño lo dice
 * `peldano_suaves` (migración 20261220130000, en producción): posición k =
 * entre el bloque k y el k+1. El texto del peldaño NO cambia: el `R=200Z1`
 * sigue en su descripción, porque es parte de la serie que mide el lector.
 *
 * Qué hay aquí:
 *   · `suavesDeLaPrincipal` (puro): los suaves de un texto de principal, con la
 *     misma regla que pinta la ventana (`suavesDeLaSerie`, trozos.ts);
 *   · `leerEnlacesDeSuaves` / `colgarSuaves`: la foto de los huecos de un
 *     peldaño y su sustitución entera (lo que usan guardar y deshacer);
 *   · `suavesPintados`: los suaves guardados de varios peldaños, con el texto
 *     de su pieza, para pintarlos.
 * Sin la tabla (otra base sin la migración) dicen `disponible: false` y quien
 * guarda sigue como antes.
 *
 * Lo llaman `app/(app)/library/escribir-entreno-actions.ts` (guardar y
 * deshacer) y `lib/library/ventana-entreno/peldanos-del-nivel.ts` (leer).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import { suavesDeLaSerie, type SuaveEnHueco } from "@/lib/library/ventana-entreno/trozos";
import type { DisciplineCode } from "@/lib/workouts/parser";

export type { SuaveEnHueco } from "@/lib/library/ventana-entreno/trozos";

/** Un hueco del peldaño y la pieza que lleva. */
export interface EnlaceDeSuave {
  posicion: number;
  session_id: string;
}

// Sin la tabla: 42P01 (Postgres) o PGRST205 (la caché de PostgREST).
const SIN_TABLA = new Set(["42P01", "PGRST205"]);

/** `peldano_suaves` aún no está en `database.types.ts`: cliente sin tipar. */
type Libre = SupabaseClient;
const libre = (s: unknown): Libre => s as Libre;

/** Los suaves de una principal escrita, por la regla de la ventana. */
export function suavesDeLaPrincipal(texto: string, disciplina: DisciplineCode): SuaveEnHueco[] {
  const l = leerEntreno(texto, disciplina);
  if (l.estado !== "uno") return [];
  return suavesDeLaSerie(l.partes.find((p) => p.esPrincipal)?.bloques);
}

export type LecturaDeEnlaces =
  | { ok: true; disponible: false }
  | { ok: true; disponible: true; enlaces: EnlaceDeSuave[] }
  | { ok: false; error: string };

/** Los huecos que tiene ahora un peldaño (la foto para deshacer). */
export async function leerEnlacesDeSuaves(supabase: unknown, workoutId: number): Promise<LecturaDeEnlaces> {
  const { data, error } = await libre(supabase)
    .from("peldano_suaves")
    .select("posicion, session_id")
    .eq("workout_id", workoutId);
  if (error) {
    if (SIN_TABLA.has(error.code ?? "")) return { ok: true, disponible: false };
    console.error("[leerEnlacesDeSuaves]", error.message);
    return { ok: false, error: "No se han podido leer los suaves del peldaño. La consulta falló." };
  }
  const enlaces = ((data ?? []) as EnlaceDeSuave[])
    .map((f) => ({ posicion: f.posicion, session_id: f.session_id }))
    .sort((a, b) => a.posicion - b.posicion);
  return { ok: true, disponible: true, enlaces };
}

/**
 * Deja los huecos del peldaño EXACTAMENTE como `enlaces`: quita los suyos y
 * pone éstos. Lo usan guardar (los nuevos) y deshacer (la foto de antes).
 */
export async function colgarSuaves(
  supabase: unknown,
  workoutId: number,
  enlaces: readonly EnlaceDeSuave[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = libre(supabase);
  const { error: delErr } = await db.from("peldano_suaves").delete().eq("workout_id", workoutId);
  if (delErr) {
    console.error("[colgarSuaves] delete:", delErr.message);
    return { ok: false, error: "No se han podido quitar los suaves que tenía el peldaño." };
  }
  if (enlaces.length === 0) return { ok: true };
  const { error } = await db
    .from("peldano_suaves")
    .insert(enlaces.map((e) => ({ workout_id: workoutId, posicion: e.posicion, session_id: e.session_id })));
  if (error) {
    console.error("[colgarSuaves] insert:", error.message);
    return { ok: false, error: "No se han podido colgar los suaves del peldaño." };
  }
  return { ok: true };
}

/**
 * Los suaves guardados de cada peldaño de `workoutIds`, con el texto de SU
 * pieza (sus partes, en orden, unidas con « + »). Sin la tabla, vacío.
 */
export async function suavesPintados(
  supabase: unknown,
  workoutIds: readonly number[],
): Promise<{ ok: true; data: Map<number, SuaveEnHueco[]> } | { ok: false; error: string }> {
  const data = new Map<number, SuaveEnHueco[]>();
  if (workoutIds.length === 0) return { ok: true, data };
  const db = libre(supabase);
  const { data: filas, error } = await db
    .from("peldano_suaves")
    .select("workout_id, posicion, session_id")
    .in("workout_id", [...workoutIds]);
  if (error) {
    if (SIN_TABLA.has(error.code ?? "")) return { ok: true, data };
    console.error("[suavesPintados]", error.message);
    return { ok: false, error: "No se han podido leer los suaves de los peldaños. La consulta falló." };
  }
  const enlaces = (filas ?? []) as Array<{ workout_id: number; posicion: number; session_id: string }>;
  if (enlaces.length === 0) return { ok: true, data };
  const sesiones = [...new Set(enlaces.map((e) => e.session_id))];
  const { data: partes, error: partesErr } = await db
    .from("session_segments")
    .select("session_id, position, custom_description")
    .in("session_id", sesiones);
  if (partesErr) {
    console.error("[suavesPintados] partes:", partesErr.message);
    return { ok: false, error: "No se han podido leer las piezas de los suaves. La consulta falló." };
  }
  const textoDe = new Map<string, string>();
  const porSesion = new Map<string, Array<{ position: number; texto: string }>>();
  for (const p of (partes ?? []) as Array<{ session_id: string; position: number; custom_description: string | null }>) {
    const t = p.custom_description?.trim();
    if (!t) continue;
    const l = porSesion.get(p.session_id) ?? [];
    l.push({ position: p.position, texto: t });
    porSesion.set(p.session_id, l);
  }
  for (const [id, l] of porSesion) textoDe.set(id, l.sort((a, b) => a.position - b.position).map((x) => x.texto).join(" + "));
  for (const e of enlaces) {
    const texto = textoDe.get(e.session_id);
    if (!texto) continue;
    const l = data.get(e.workout_id) ?? [];
    l.push({ posicion: e.posicion, texto });
    data.set(e.workout_id, l);
  }
  for (const l of data.values()) l.sort((a, b) => a.posicion - b.posicion);
  return { ok: true, data };
}
