/**
 * LO QUE CONSUME EL SELECTOR DE PLANIFICACIÓN — un nivel de una celda, con sus
 * peldaños EN SU ORDEN y las derivadas de cada uno (contrato del §6 de
 * `docs/specs/rejilla-derivada/propuesta.md`).
 *
 * Hoy el plan ordena por dureza (`select-rung-by-semantics.ts`): p5→p3→p4→p9.
 * Con esto lee su orden (1…10; saltar vale, DOCTRINA 15-oct) y, por cada
 * peldaño, sus versiones −vol · −dens · +dens · +vol para «Duplicar y
 * progresar». No escribe nada: una derivada elegida se guarda por la única
 * puerta (`escribirPeldanoCore`) y, si se quiere en los diez niveles, con
 * `generarParaDiezNiveles`.
 *
 * Quién lo llama: el selector de planificación (otra tanda) desde una server
 * action. Sin `supabase`, abre el cliente de la sesión.
 *
 * Un fallo de lectura LANZA (con mensaje legible): una lista vacía significa
 * «este nivel no tiene peldaños», nunca «la consulta falló».
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import type { SourceFamily } from "@/lib/library/version-lineage";
import { leerCeldaDerivable, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import { derivarNivel, type Columna, type Derivada, type OpcionesDeDerivacion } from "@/lib/library/derivar-nivel";

type Db = SupabaseClient<Database>;

/** Un peldaño del nivel, como lo pide el selector (§6). */
export interface PeldanoParaSelector {
  workout_id: number;
  variation_index: number;
  texto: string;
  procedencia: SourceFamily;
  derivadas: Record<Columna, Derivada[]>;
}

/**
 * `leerNivelParaSelector(coord, nivel)` — §6. Sale en su orden, 1…10.
 * `coord` admite un `CellCoord` (su `level_n` se ignora: manda `nivel`).
 */
export async function leerNivelParaSelector(
  coord: CoordenadaDeCelda & { level_n?: number },
  nivel: number,
  supabase?: Db,
  opciones?: OpcionesDeDerivacion,
): Promise<PeldanoParaSelector[]> {
  if (!Number.isInteger(nivel) || nivel < 1 || nivel > 10) throw new Error(`Nivel ${nivel} no válido.`);
  const db = supabase ?? (await createClient());
  const celda = await leerCeldaDerivable(db, {
    discipline_code: coord.discipline_code,
    zone_code: coord.zone_code,
    objective_code: coord.objective_code,
  });
  if (!celda.ok) throw new Error(celda.error);
  return paraSelector(derivarNivel(celda.data, nivel, opciones));
}

/** La fila de la rejilla en la forma del contrato (puro; lo prueban los tests). */
export function paraSelector(filas: ReturnType<typeof derivarNivel>): PeldanoParaSelector[] {
  return [...filas]
    .sort((a, b) => a.variation_index - b.variation_index)
    .map((f) => ({
      workout_id: f.workout_id,
      variation_index: f.variation_index,
      texto: f.texto,
      procedencia: f.procedencia,
      derivadas: f.derivadas,
    }));
}
