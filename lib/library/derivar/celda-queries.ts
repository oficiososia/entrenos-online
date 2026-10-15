/**
 * LEER UNA CELDA DE LA BASE para derivarla: sus diez niveles (con el volumen de
 * zona y el candado) y todos sus peldaños con `variation_index`, suyos y de
 * máquina. Recibe el cliente de Supabase (el de la sesión o el de servicio).
 *
 * Quién lo llama: `leer-nivel-para-selector.ts` (P9) y
 * `generar-diez-niveles.ts` (P8). Diseño: `docs/specs/rejilla-derivada/
 * propuesta.md` §6.
 *
 * Una celda son como mucho 10 niveles × 10 peldaños = 100 filas: muy lejos del
 * tope silencioso de 1.000 de PostgREST. Una consulta que falla se devuelve
 * como fallo, NUNCA como «no hay datos» (la lección de los errores tragados).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { CeldaDerivable, NivelDeCelda, PeldanoDeCelda } from "./celda";

type Db = SupabaseClient<Database>;

/** La coordenada de una celda: disciplina × zona × objetivo (su «bloque»). */
export interface CoordenadaDeCelda {
  discipline_code: DisciplineCode;
  zone_code: string;
  objective_code: string;
}

export interface NivelDeBase extends NivelDeCelda {
  level_id: number;
  level_locked: boolean;
}

export interface PeldanoDeBase extends PeldanoDeCelda {
  block_id: number;
  peldano_locked: boolean;
}

/** La celda tal como está en la base, lista para derivar y para escribir. */
export interface CeldaDeBase extends CeldaDerivable {
  ids: { discipline_id: number; zone_id: number; objective_id: number };
  /** Los diez niveles canónicos, existan o no sus bloques (`block_id` null). */
  niveles: NivelDeBase[];
  peldanos: PeldanoDeBase[];
}

export type LecturaDeCelda = { ok: true; data: CeldaDeBase } | { ok: false; error: string };

const FALLO = "No se ha podido leer la celda. La consulta falló.";

export async function leerCeldaDerivable(supabase: Db, coord: CoordenadaDeCelda): Promise<LecturaDeCelda> {
  const { data: disc, error: e1 } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", coord.discipline_code)
    .maybeSingle();
  if (e1) return { ok: false, error: FALLO };
  if (!disc) return { ok: false, error: "Disciplina no válida." };
  const { data: zona, error: e2 } = await supabase
    .from("zones")
    .select("id")
    .eq("code", coord.zone_code)
    .eq("discipline_id", disc.id)
    .maybeSingle();
  if (e2) return { ok: false, error: FALLO };
  if (!zona) return { ok: false, error: `Zona ${coord.zone_code} no válida.` };
  const { data: obj, error: e3 } = await supabase
    .from("objectives")
    .select("id")
    .eq("code", coord.objective_code)
    .maybeSingle();
  if (e3) return { ok: false, error: FALLO };
  if (!obj) return { ok: false, error: "Objetivo no válido." };

  // La tabla de niveles es diminuta: se filtra 1…10 abajo, en código.
  const { data: niveles, error: e4 } = await supabase.from("athlete_levels").select("id, n");
  if (e4 || !niveles) return { ok: false, error: FALLO };

  const { data: bloques, error: e5 } = await supabase
    .from("workout_blocks")
    .select("id, level_id, zone_volume_meters, zone_volume_seconds, level_locked")
    .eq("discipline_id", disc.id)
    .eq("zone_id", zona.id)
    .eq("objective_id", obj.id);
  if (e5 || !bloques) return { ok: false, error: FALLO };

  const ids = bloques.map((b) => b.id);
  let filas: Array<{
    id: number;
    block_id: number;
    variation_index: number | null;
    description: string | null;
    source: string | null;
    peldano_locked: boolean;
  }> = [];
  if (ids.length > 0) {
    const { data, error } = await supabase
      .from("workouts")
      .select("id, block_id, variation_index, description, source, peldano_locked")
      .in("block_id", ids);
    // Las alternativas colgadas (`variation_index` nulo) se apartan abajo: no
    // son peldaños de la escalera.
    if (error || !data) return { ok: false, error: FALLO };
    filas = data;
  }

  const nDeNivel = new Map(niveles.map((l) => [l.id, l.n]));
  const bloquePorNivel = new Map(bloques.map((b) => [nDeNivel.get(b.level_id) ?? -1, b]));
  const nivelDeBloque = new Map(bloques.map((b) => [b.id, nDeNivel.get(b.level_id) ?? -1]));

  const nivelesDeBase: NivelDeBase[] = niveles
    .filter((l) => l.n >= 1 && l.n <= 10)
    .sort((a, b) => a.n - b.n)
    .map((l) => {
      const b = bloquePorNivel.get(l.n);
      return {
        nivel: l.n,
        level_id: l.id,
        block_id: b?.id ?? null,
        zona_m: b?.zone_volume_meters ?? null,
        zona_s: b?.zone_volume_seconds ?? null,
        level_locked: b?.level_locked ?? false,
      };
    });

  const peldanos: PeldanoDeBase[] = filas
    // Un peldaño SIN notación (los que dejó mudos la propagación vieja) también
    // ocupa su sitio: se lee con texto vacío y no se deriva, pero no se pisa.
    .filter((w) => w.variation_index != null)
    .map((w) => ({
      workout_id: w.id,
      block_id: w.block_id,
      nivel: nivelDeBloque.get(w.block_id) ?? -1,
      variation_index: w.variation_index!,
      texto: (w.description ?? "").trim(),
      source: w.source,
      peldano_locked: w.peldano_locked,
    }))
    .filter((p) => p.nivel >= 1 && p.nivel <= 10);

  return {
    ok: true,
    data: {
      disciplina: coord.discipline_code,
      zona: coord.zone_code,
      objetivo: coord.objective_code,
      ids: { discipline_id: disc.id, zone_id: zona.id, objective_id: obj.id },
      niveles: nivelesDeBase,
      peldanos,
    },
  };
}
