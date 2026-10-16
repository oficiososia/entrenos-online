/**
 * SUSTITUIR UN PELDAÑO DE MÁQUINA EN SU SITIO, guardando antes lo que había.
 *
 * Qué hace: escribe un texto nuevo en el peldaño (nivel, `variation_index`) que
 * hoy ocupa uno de máquina, EN SU SITIO —mismo `workouts.id`, mismo
 * `variation_index`—, por la única puerta (`escribirPeldanoCore`), y antes
 * guarda el texto, la estructura y el origen sustituidos en
 * `peldanos_sustituidos` (migración `20261015170000_peldanos_sustituidos.sql`).
 * Su respuesta del 15-oct: lo de máquina se ARCHIVA al sustituirlo, no se
 * borra; y `workouts` no tiene archivo, así que el archivo es esa tabla.
 * Con un SEGUNDO BLOQUE en el nivel (segundo-bloque.ts) escribe en el bloque
 * del peldaño (`bloque_n` del sitio), nunca en la coordenada a secas.
 *
 * Lo que NUNCA hace:
 *  · sustituir un peldaño suyo (`esDelEntrenador`): lo comprueba aquí, no
 *    solo quien llama;
 *  · sustituir uno EN USO —referenciado por alguna `workout_assignments` o
 *    algún hueco vivo de `group_plan_slots`—:
 *    mismo id, así que el atleta vería cambiar su sesión ya puesta. Se
 *    devuelve «en uso» y quien llama lo enseña;
 *  · escribir sin la tabla del archivo: si falta la migración (42P01 /
 *    PGRST205) se para ANTES de tocar nada, con «Falta aplicar la migración de
 *    peldaños sustituidos».
 *
 * Quién lo llama: `lib/library/rehacer-maquina.ts` (P7: rehacer los de máquina
 * desde su peldaño de arriba) y `lib/library/generar-diez-niveles.ts` (un
 * peldaño suyo nuevo en un nivel con diez sustituye a uno de máquina).
 * Deshacer: `deshacerSustituciones`, en orden inverso.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import { esDelEntrenador, type WorkoutSource } from "@/lib/library/version-lineage";
import { faltaLaColumna } from "@/lib/library/segundo-bloque";
import {
  deshacerPeldanoCore,
  escribirPeldanoCore,
  resolveCellIds,
  type PeldanoEscrito,
} from "@/lib/library/catalog-cell-core";

type Db = SupabaseClient<Database>;

export const FALTA_MIGRACION_SUSTITUIDOS =
  "Falta aplicar la migración de peldaños sustituidos (supabase/migrations/20261015170000_peldanos_sustituidos.sql): sin ella no se puede guardar lo que se sustituye.";

/** La tabla nueva aún no está en los tipos generados: se habla con ella sin tipar. */
function tablaDeSustituidos(supabase: Db) {
  return (supabase as unknown as SupabaseClient).from("peldanos_sustituidos");
}

/** ¿Está la tabla del archivo? Antes de escribir NADA. */
export async function comprobarArchivo(supabase: Db): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await tablaDeSustituidos(supabase).select("id").limit(1);
  if (!error) return { ok: true };
  if (isMissingRelationError(error)) return { ok: false, error: FALTA_MIGRACION_SUSTITUIDOS };
  return { ok: false, error: "No se ha podido leer el archivo de peldaños sustituidos. La consulta falló." };
}

/**
 * Los peldaños de `ids` que están EN USO: los referencia alguna sesión puesta
 * a un atleta (`workout_assignments`) o algún hueco vivo del plan de un grupo
 * (`group_plan_slots` sin `borrado_en`). Medido el 16-oct: el 2565 está en un
 * hueco de grupo sin ninguna asignación, y mirar solo las asignaciones lo daba
 * por libre.
 */
export async function peldanosEnUso(
  supabase: Db,
  ids: readonly number[],
): Promise<{ ok: true; data: Set<number> } | { ok: false; error: string }> {
  if (ids.length === 0) return { ok: true, data: new Set() };
  const [asignadas, deGrupo] = await Promise.all([
    supabase.from("workout_assignments").select("workout_id").in("workout_id", [...ids]),
    supabase.from("group_plan_slots").select("workout_id").in("workout_id", [...ids]).is("borrado_en", null),
  ]);
  if (asignadas.error || deGrupo.error) {
    return { ok: false, error: "No se ha podido comprobar qué peldaños están en uso. La consulta falló." };
  }
  return {
    ok: true,
    data: new Set(
      [...(asignadas.data ?? []), ...(deGrupo.data ?? [])]
        .map((r) => r.workout_id)
        .filter((x): x is number => x != null),
    ),
  };
}

/**
 * El `bloque_n` de un bloque, o `n: null` si la columna no existe (sin la
 * migración del segundo bloque: un bloque por nivel).
 */
async function bloqueNDeUnBloque(
  supabase: Db,
  blockId: number,
): Promise<{ ok: true; n: number | null } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select("bloque_n" as never)
    .eq("id", blockId)
    .maybeSingle();
  if (error) {
    if (faltaLaColumna(error)) return { ok: true, n: null };
    return { ok: false, error: "No se ha podido leer el bloque del peldaño. La consulta falló." };
  }
  return { ok: true, n: ((data as { bloque_n?: number | null } | null)?.bloque_n ?? 1) as number };
}

/** La coordenada de la celda (disciplina × zona × objetivo). */
export interface CeldaDeLaSustitucion {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
}

/**
 * Lo que se sustituye: el peldaño de máquina que ocupa el sitio. Su sitio es
 * (nivel, `bloque_n`, `variation_index` DENTRO de su bloque, 1…10): con un
 * segundo bloque en el nivel, la escritura va a ESE bloque y no a la
 * coordenada a secas (segundo-bloque.ts). Quien tiene su número en el nivel
 * (#11…) lo pasa por `sitioEnElNivel`.
 */
export interface Sustituible {
  workout_id: number;
  nivel: number;
  variation_index: number;
  /** El bloque del nivel (ausente ≡ 1, el de siempre). */
  bloque_n?: number;
}

/** Una sustitución hecha: lo escrito (con su foto para deshacer) y la fila del archivo. */
export interface Sustitucion {
  escrito: PeldanoEscrito;
  sustituido_id: number;
}

export type ResultadoSustitucion =
  | { ok: true; data: Sustitucion }
  | { ok: false; error: string; motivo?: "en_uso" | "suyo" | "falta_migracion" | "cambio" | "duplicado" };

/**
 * Sustituye UN peldaño de máquina en su sitio. Comprueba de nuevo, en el
 * momento de escribir, que sigue siendo de máquina y que no está en uso (lo
 * que enseñó la vista previa puede haber cambiado). Si escribir falla después
 * de archivar, borra su fila del archivo: no queda medio hecho.
 */
export async function sustituirEnSuSitio(
  supabase: Db,
  userId: string,
  celda: CeldaDeLaSustitucion,
  objetivo: Sustituible,
  texto: string,
  source: WorkoutSource,
): Promise<ResultadoSustitucion> {
  const { data: fila, error } = await supabase
    .from("workouts")
    .select("id, block_id, variation_index, description, structure, source")
    .eq("id", objetivo.workout_id)
    .maybeSingle();
  if (error) return { ok: false, error: "No se ha podido leer el peldaño que se sustituye. La consulta falló." };
  if (!fila || fila.variation_index !== objetivo.variation_index) {
    return { ok: false, error: "Ese peldaño ha cambiado desde la vista previa: vuelve a abrirla.", motivo: "cambio" };
  }
  if (esDelEntrenador(fila.source)) {
    return { ok: false, error: "Ese peldaño es tuyo: no se sustituye.", motivo: "suyo" };
  }
  // La puerta escribe por COORDENADA: el peldaño tiene que vivir en el bloque
  // de esa celda y ese nivel, o se escribiría en otro sitio.
  const ids = await resolveCellIds(supabase, { ...celda, level_n: objetivo.nivel });
  if (!ids.ok) return ids;
  const { data: bloque, error: errBloque } = await supabase
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, objective_id, level_id")
    .eq("id", fila.block_id)
    .maybeSingle();
  if (errBloque) return { ok: false, error: "No se ha podido leer el nivel del peldaño. La consulta falló." };
  if (
    !bloque ||
    bloque.discipline_id !== ids.ids.discipline_id ||
    bloque.zone_id !== ids.ids.zone_id ||
    bloque.objective_id !== ids.ids.objective_id ||
    bloque.level_id !== ids.ids.level_id
  ) {
    return { ok: false, error: "Ese peldaño no es de esa celda y ese nivel: no se sustituye.", motivo: "cambio" };
  }
  // Su BLOQUE (segundo-bloque.ts): con la migración, la escritura va al bloque
  // con su número; sin ella (42703) solo hay uno, el de la coordenada.
  const bloqueN = await bloqueNDeUnBloque(supabase, bloque.id);
  if (!bloqueN.ok) return bloqueN;
  if ((bloqueN.n ?? 1) !== (objetivo.bloque_n ?? 1)) {
    return { ok: false, error: "Ese peldaño ha cambiado desde la vista previa: vuelve a abrirla.", motivo: "cambio" };
  }
  const uso = await peldanosEnUso(supabase, [fila.id]);
  if (!uso.ok) return uso;
  if (uso.data.has(fila.id)) {
    return { ok: false, error: "Ese peldaño está en uso en alguna sesión puesta: no se sustituye.", motivo: "en_uso" };
  }

  const { data: archivada, error: errArchivo } = await tablaDeSustituidos(supabase)
    .insert({
      workout_id: fila.id,
      block_id: fila.block_id,
      variation_index: fila.variation_index,
      description: fila.description,
      structure: fila.structure,
      source: fila.source,
      por_usuario: userId,
    })
    .select("id")
    .single();
  if (errArchivo || !archivada) {
    if (isMissingRelationError(errArchivo)) return { ok: false, error: FALTA_MIGRACION_SUSTITUIDOS, motivo: "falta_migracion" };
    return { ok: false, error: "No se ha podido guardar lo que se sustituye. No se ha escrito nada." };
  }
  const sustituidoId = Number((archivada as { id: number | string }).id);

  const w = await escribirPeldanoCore(
    supabase,
    userId,
    { ...celda, level_n: objetivo.nivel },
    objetivo.variation_index,
    texto,
    source,
    // Lo que se sustituye ya está archivado: perderlo en `workouts` es lo pedido.
    { confirmarPerdida: true, ...(bloqueN.n != null ? { bloqueN: bloqueN.n } : {}) },
  );
  if (!w.ok || w.data.workout_id !== fila.id) {
    await tablaDeSustituidos(supabase).delete().eq("id", sustituidoId);
    if (!w.ok && w.duplicado) return { ok: false, error: w.error, motivo: "duplicado" };
    return { ok: false, error: w.ok ? "El peldaño se ha escrito en otro sitio: no se sustituye." : w.error };
  }
  return { ok: true, data: { escrito: w.data, sustituido_id: sustituidoId } };
}

/** Deshace sustituciones en orden inverso: el texto de antes vuelve y su fila del archivo se borra. */
export async function deshacerSustituciones(
  supabase: Db,
  hechas: readonly Sustitucion[],
  zonaDeLaCelda: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const s of [...hechas].reverse()) {
    const r = await deshacerPeldanoCore(supabase, s.escrito, zonaDeLaCelda);
    if (!r.ok) return { ok: false, error: r.error };
    const { error } = await tablaDeSustituidos(supabase).delete().eq("id", s.sustituido_id);
    if (error) return { ok: false, error: "Se ha devuelto el peldaño, pero no se ha podido quitar su copia del archivo." };
  }
  return { ok: true };
}

/* ========================================================================== */
/* Lo que viaja al cliente para «Deshacer», validado al volver                  */
/* ========================================================================== */

const fotoSchema = z.object({
  workout_id: z.number().int().positive(),
  description: z.string().nullable(),
  structure: z.unknown(),
  structure_status: z.string().nullable(),
  source: z.string().nullable(),
  execution_notes: z.string().nullable(),
});

/** Un `PeldanoEscrito` tal como sale de `escribirPeldanoCore` (mismo esquema que «Escribir un entreno»). */
export const peldanoEscritoSchema = z.object({
  block_id: z.number().int().positive(),
  workout_id: z.number().int().positive(),
  variation_index: z.number().int().min(1).max(10),
  bloque_creado: z.boolean(),
  antes: fotoSchema.nullable(),
  cabecera_antes: z
    .object({
      structure: z.unknown(),
      target_duration_seconds: z.number().nullable(),
      target_volume_meters: z.number().nullable(),
    })
    .nullable(),
});

export const sustitucionSchema = z.object({
  escrito: peldanoEscritoSchema,
  sustituido_id: z.number().int().positive(),
});
