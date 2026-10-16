/**
 * selector-del-hueco-datos.ts — lo que el selector del hueco
 * (selector-del-hueco.ts, puro) necesita de la base. SOLO LEE y no trae un
 * catálogo propio: reusa lo que ya hay.
 *
 *  · El MENÚ (deporte → zonas → tipos) sale del índice del catálogo que el
 *    sugeridor del hueco YA ha cargado para sugerir (`loadCatalogIndex`): aquí
 *    solo se lee la tabla de objetivos (cinco filas) para sus nombres. Viaja
 *    con las sugerencias, una vez por apertura del diálogo. Lo llaman
 *    `sugerenciasParaElHueco` (planificador-actions.ts) y
 *    `sugerenciasParaHuecoDelGrupo` (lib/grupos/sugeridor-del-grupo.ts).
 *  · La CELDA elegida, con sus diez niveles y todos sus peldaños, es
 *    `leerCeldaDerivable` (lib/library/derivar/celda-queries.ts), la lectura
 *    de la rejilla derivada; la medida y el TSS de cada peldaño, la ficha de
 *    `fichasDeEntrenos` (lib/grupos/plan-del-grupo-queries.ts). La pide la
 *    acción `celdaParaElHueco` al elegir el tercer paso.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerCeldaDerivable, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import type { CeldaDerivable } from "@/lib/library/derivar/celda";
import { fichasDeEntrenos } from "@/lib/grupos/plan-del-grupo-queries";
import { menuDeLaBiblioteca, type FilaDelMenu, type MenuDeLaBiblioteca } from "./selector-del-hueco";

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * El menú de su biblioteca desde el índice ya cargado. `null` si no se pudo
 * leer la tabla de objetivos: el diálogo deja el primer paso y lo dice.
 */
export async function cargarMenuDeLaBiblioteca(
  supabase: SupabaseLike,
  index: readonly FilaDelMenu[],
  disciplinaPorId: ReadonlyMap<number, string>,
): Promise<MenuDeLaBiblioteca | null> {
  const { data, error } = await supabase.from("objectives").select("id, code, name");
  if (error || !data) {
    console.error("[cargarMenuDeLaBiblioteca] objectives", error);
    return null;
  }
  const objetivoPorId = new Map(
    (data as Array<{ id: number; code: string; name: string | null }>).map((o) => [o.id, { code: o.code, name: o.name ?? o.code }] as const),
  );
  return menuDeLaBiblioteca(index, { disciplinaPorId, objetivoPorId });
}

/** La medida y el TSS de un peldaño (los de su bloque). */
export interface FichaDelPeldano {
  duracionS: number | null;
  volumenM: number | null;
  tss: number | null;
}

/** La celda elegida, lista para el diálogo: sus niveles, sus peldaños y la ficha de cada uno. */
export interface CeldaDelHueco extends CeldaDerivable {
  /** `workoutId` → su ficha. */
  fichas: Record<number, FichaDelPeldano>;
}

export async function cargarCeldaDelHueco(
  supabase: SupabaseLike,
  coord: CoordenadaDeCelda,
): Promise<{ ok: true; data: CeldaDelHueco } | { ok: false; error: string }> {
  const leida = await leerCeldaDerivable(supabase as unknown as SupabaseClient<Database>, coord);
  if (!leida.ok) return leida;
  const c = leida.data;
  const fichas: Record<number, FichaDelPeldano> = {};
  for (const [id, f] of await fichasDeEntrenos(supabase, c.peldanos.map((p) => p.workout_id))) {
    fichas[id] = { duracionS: f.duracionS, volumenM: f.metros, tss: f.tss };
  }
  return {
    ok: true,
    data: {
      disciplina: c.disciplina,
      zona: c.zona,
      objetivo: c.objetivo,
      niveles: c.niveles.map((n) => ({ nivel: n.nivel, block_id: n.block_id, zona_m: n.zona_m, zona_s: n.zona_s })),
      peldanos: c.peldanos.map((p) => ({
        workout_id: p.workout_id,
        nivel: p.nivel,
        variation_index: p.variation_index,
        texto: p.texto,
        source: p.source,
      })),
      fichas,
    },
  };
}
