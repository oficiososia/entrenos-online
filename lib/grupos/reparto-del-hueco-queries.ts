/**
 * reparto-del-hueco-queries.ts — LEE lo que el modal del hueco necesita para
 * enseñar, en vivo, lo que le toca a cada atleta del grupo
 * (`DatosDeNiveles`, reparto-del-hueco.ts): la escalera de la familia del
 * entreno de referencia en TODOS los niveles, sus fichas (notación y medida
 * del bloque), las traducciones de nivel y los miembros del grupo con sus
 * niveles por disciplina. Una lectura al abrir el modal; lo demás es puro.
 *
 * El índice NO es el catálogo entero (eso tardaba ~5 s en abrir la tabla): es
 * el de la CELDA del entreno (`cargarIndiceDeLaCelda`, las mismas filas que
 * esa celda tiene en el índice que usan «Aplicar» y «Ver como»), recortado a
 * lo que `resolverHueco` lee (`indiceDelHueco`): el entreno y su familia.
 *
 * Lo llama `nivelesDelHuecoAction` (app/(app)/athletes/grupos/plan-del-grupo-actions.ts).
 */

import { cargarIndiceDeLaCelda } from "@/lib/periodization/duplicar-semanas";

import { colgadasDeLosHuecos } from "./colgadas-del-hueco";
import { cargarTraducciones, fichasDeEntrenos, nivelesDeAtletas, type SupabaseLike } from "./plan-del-grupo-queries";
import type { FilaDelIndice } from "./hueco";
import { indiceDelHueco, type DatosDeNiveles, type MiembroConNiveles } from "./reparto-del-hueco";

function nombreDeAtleta(a: { first_name?: string | null; last_name?: string | null } | null | undefined): string {
  return `${a?.first_name ?? ""} ${a?.last_name ?? ""}`.trim() || "Atleta";
}

/** Los datos de niveles del hueco del grupo `grupoId` con el entreno de referencia `workoutId` (null = texto libre). */
export async function leerNivelesDelHueco(
  supabase: SupabaseLike,
  grupoId: string,
  workoutId: number | null,
): Promise<{ ok: true; data: DatosDeNiveles } | { ok: false; error: string }> {
  const [mRes, t, delCatalogo, colgadas] = await Promise.all([
    supabase.from("athlete_group_members").select("athlete_id, athletes ( first_name, last_name )").eq("group_id", grupoId),
    cargarTraducciones(supabase),
    workoutId != null ? cargarIndiceDeLaCelda(supabase, workoutId) : Promise.resolve([]),
    // Si el hueco eligió una alternativa colgada, ella y las de los otros niveles.
    workoutId != null ? colgadasDeLosHuecos(supabase, [workoutId]) : Promise.resolve([]),
  ]);
  const index: FilaDelIndice[] = [...delCatalogo, ...colgadas];
  if (mRes.error) return { ok: false, error: "No he podido leer los atletas del grupo." };
  const crudos = ((mRes.data ?? []) as Array<{ athlete_id: string; athletes?: unknown }>).map((m) => {
    const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as { first_name?: string; last_name?: string } | null;
    return { athleteId: m.athlete_id, nombre: nombreDeAtleta(a) };
  });
  const indice = indiceDelHueco(index, workoutId);
  // Los niveles de los miembros y las fichas de la escalera no dependen entre sí: a la vez.
  const [niveles, fichasLeidas] = await Promise.all([
    nivelesDeAtletas(
      supabase,
      crudos.map((m) => m.athleteId),
      t,
    ),
    fichasDeEntrenos(
      supabase,
      indice.map((r) => r.workoutId),
    ),
  ]);
  const miembros: MiembroConNiveles[] = crudos
    .map((m) => ({ ...m, niveles: { ...(niveles.get(m.athleteId) ?? {}) } }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const fichas: DatosDeNiveles["fichas"] = {};
  for (const [id, f] of fichasLeidas) fichas[id] = { titulo: f.titulo, duracionS: f.duracionS, metros: f.metros };
  return {
    ok: true,
    data: { indice, niveles: [...t.levelIdByN].map(([n, id]) => [n, id] as [number, number]), fichas, miembros },
  };
}
