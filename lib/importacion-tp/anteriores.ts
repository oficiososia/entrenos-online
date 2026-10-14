/**
 * «IMPORTACIONES ANTERIORES» — la lectura de `tp_importaciones` que pinta la
 * página de importación.
 *
 * Lo llama `app/(app)/athletes/importar/page.tsx`. Recibe el cliente del
 * entrenador (la RLS decide qué es suyo).
 *
 * ## Tres respuestas, nunca una lista vacía que mienta
 *
 *   · `ok` — las importaciones, de la más reciente a la más antigua (puede ser
 *     una lista vacía de verdad: no ha importado nada).
 *   · `falta_migracion` — la tabla no existe (`20261014130100_importaciones_tp.sql`
 *     sin aplicar). La pantalla lo dice con todas sus letras y desactiva el
 *     botón de crear, porque sin ella no se puede apuntar la importación ni,
 *     por tanto, deshacerla. NO es «no has importado nada».
 *   · `error` — cualquier otro fallo de lectura, ya traducido y anotado en el
 *     registro del servidor.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { faltaLaMigracion } from "./importaciones";
import { leerResumen, type ResumenGuardado } from "./resumen";

export interface ImportacionAnterior {
  id: string;
  /** Instante ISO de cuando se hizo. */
  creadaEn: string;
  atletasCreados: number;
  gruposCreados: number;
  /** Instante ISO de cuando se deshizo; null = sigue en pie. */
  deshechaEn: string | null;
  /** Las cifras de la pasada en seco; null en una fila sin ellas. */
  resumen: ResumenGuardado | null;
}

export type LecturaDeAnteriores =
  | { estado: "ok"; importaciones: ImportacionAnterior[] }
  | { estado: "falta_migracion" }
  | { estado: "error"; error: string };

/** Cuántas se leen: más de esto no cabe en una pantalla y no sirve para deshacer. */
export const MAXIMO_DE_ANTERIORES = 50;

export async function leerImportacionesAnteriores(
  supabase: SupabaseClient<Database>,
  coachId: string,
): Promise<LecturaDeAnteriores> {
  const { data, error } = await supabase
    .from("tp_importaciones")
    .select("id, created_at, atletas_creados, grupos_creados, resumen, deshecha_at")
    .eq("coach_id", coachId)
    .order("created_at", { ascending: false })
    .limit(MAXIMO_DE_ANTERIORES);

  if (error) {
    if (faltaLaMigracion(error)) return { estado: "falta_migracion" };
    return {
      estado: "error",
      error: registrarError("importacion_tp.leer_anteriores", error, {
        userId: coachId,
        queIntentaba: "Leer tus importaciones anteriores",
      }).mensaje,
    };
  }

  return {
    estado: "ok",
    importaciones: (data ?? []).map((f) => ({
      id: f.id,
      creadaEn: f.created_at,
      atletasCreados: (f.atletas_creados ?? []).length,
      gruposCreados: (f.grupos_creados ?? []).length,
      deshechaEn: f.deshecha_at,
      resumen: leerResumen(f.resumen),
    })),
  };
}
