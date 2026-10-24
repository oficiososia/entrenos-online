/**
 * temporadas-vecinas-queries.ts — Lee la ESTRUCTURA (bloques y semanas) de las
 * temporadas vecinas del contenedor abierto, para pintarlas seguidas en solo
 * lectura (`temporadas-vecinas.ts`). No hay lectura propia: es
 * `leerEstructurasGuardadas`, en tanda, sin contar lo que cuelga de cada
 * semana (la vecina no se edita aquí).
 *
 * Fail-soft: una vecina que no se pudo leer no sale y lo dice en `avisos`; el
 * mapa del abierto se pinta igual. Lo llama
 * `app/(app)/athletes/[id]/temporada/page.tsx`. Cliente estructural.
 */

import { leerEstructurasGuardadas } from "./estructura-guardada-queries";
import type { SupabaseLike } from "./casillas-queries";
import type { TemporadaVecina } from "./temporadas-vecinas";

export async function leerTemporadasVecinas(
  supabase: SupabaseLike,
  contenedores: ReadonlyArray<{ id: string; inicio: string; fin: string }>,
): Promise<{ vecinas: TemporadaVecina[]; avisos: string[] }> {
  if (contenedores.length === 0) return { vecinas: [], avisos: [] };
  try {
    const leidas = await leerEstructurasGuardadas(
      supabase,
      contenedores.map((c) => ({ id: c.id, start_date: c.inicio, end_date: c.fin })),
      async () => ({ porSemana: new Map(), error: null }),
    );
    const vecinas: TemporadaVecina[] = [];
    const avisos: string[] = [];
    for (const c of contenedores) {
      const r = leidas.get(c.id);
      if (r?.ok) vecinas.push({ id: c.id, inicio: c.inicio, fin: c.fin, guardado: r.data.guardado });
      else avisos.push(`No se pudo leer la temporada vecina: ${r?.error ?? "sin respuesta"}`);
    }
    return { vecinas, avisos };
  } catch (err) {
    return { vecinas: [], avisos: [`No se pudo leer la temporada vecina: ${err instanceof Error ? err.message : "error"}`] };
  }
}
