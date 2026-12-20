/**
 * LOS PELDAÑOS DE UN NIVEL, para la ventana «Meter un entreno».
 *
 * Qué hace: lee los peldaños de un nivel de un bloque (disciplina × zona ×
 * objetivo × nivel) con lo que la ventana necesita para ofrecer «Sustituir el
 * #k» o «Añadir como #n»: su número en el nivel, su texto, si es suyo o de la
 * máquina, si está en uso (una sesión puesta o un hueco de grupo) y si tiene
 * candado, y los suaves entre bloques que tiene guardados como pieza
 * (`peldano_suaves`, M16), para pintarlos desde ahí. No escribe nada.
 *
 * Quién lo llama: `app/(app)/library/ventana-entreno-actions.ts`. Recibe el
 * cliente de Supabase. Una consulta que falla se devuelve como fallo, nunca
 * como «no hay peldaños».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { suavesPintados, type SuaveEnHueco } from "@/lib/library/piezas/suaves-del-peldano";
import { peldanosEnUso } from "@/lib/library/sustituir-peldano";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import type { DisciplineCode } from "@/lib/workouts/parser";

type Db = SupabaseClient<Database>;

export interface PeldanoDelNivel {
  workout_id: number;
  /** Su número en el nivel (#1…#10; #11… es el segundo bloque). */
  indice: number;
  texto: string;
  suyo: boolean;
  en_uso: boolean;
  candado: boolean;
  /** Los suaves entre bloques guardados como pieza (hueco → su texto). Ausente si no tiene. */
  suaves?: SuaveEnHueco[];
}

export interface PeldanosDelNivel {
  /** `workout_blocks.id` del nivel, o `null` si el nivel todavía no existe. */
  block_id: number | null;
  peldanos: PeldanoDelNivel[];
}

export async function peldanosDelNivel(
  supabase: Db,
  coord: { discipline_code: DisciplineCode; zone_code: string; objective_code: string; level_n: number },
): Promise<{ ok: true; data: PeldanosDelNivel } | { ok: false; error: string }> {
  const celda = await leerCeldaDerivable(supabase, coord);
  if (!celda.ok) return celda;
  const nivel = celda.data.niveles.find((n) => n.nivel === coord.level_n);
  const delNivel = celda.data.peldanos.filter((p) => p.nivel === coord.level_n);
  const uso = await peldanosEnUso(supabase, delNivel.map((p) => p.workout_id));
  if (!uso.ok) return uso;
  // Los suaves son un adorno de la lectura: si no se leen, la ventana pinta
  // los del texto (que siguen en el peldaño) y no se para por ello.
  const suaves = await suavesPintados(supabase, delNivel.map((p) => p.workout_id));
  const suavesDe = suaves.ok ? suaves.data : new Map<number, SuaveEnHueco[]>();
  return {
    ok: true,
    data: {
      block_id: nivel?.block_id ?? null,
      peldanos: delNivel
        .map((p) => ({
          workout_id: p.workout_id,
          indice: p.variation_index,
          texto: p.texto,
          suyo: esDelEntrenador(p.source),
          en_uso: uso.data.has(p.workout_id),
          candado: p.peldano_locked,
          ...(suavesDe.get(p.workout_id)?.length ? { suaves: suavesDe.get(p.workout_id) } : {}),
        }))
        .sort((a, b) => a.indice - b.indice),
    },
  };
}
