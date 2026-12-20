/**
 * buscar-queries.ts — LEER LOS CANDIDATOS de un pedido: sus peldaños de la
 * disciplina y zona pedidas (todas las celdas, todos los bloques) en el nivel
 * del atleta y en N10, y, si en su nivel no hay nada de una celda, la BAJADA a
 * su nivel de los de N10 que encajan (`generarParaDiezNiveles` en vista
 * previa: no escribe). Lo ordena `buscar.ts`.
 *
 * Una consulta que falla es un fallo, nunca «no hay nada» (la lección de los
 * errores tragados). Bici·Z4 entera son 20 filas: lejos del tope de 1.000.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts`. Recibe el cliente.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { generarParaDiezNiveles } from "@/lib/library/generar-diez-niveles";
import type { PeldanoComparable } from "@/lib/library/firma-exacta";
import { bloqueNDeLosNiveles, nDelBloque, posicionEnElNivel } from "@/lib/library/segundo-bloque";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import { buscarEnLaBiblioteca, celdaDelTerreno, terrenoDelPedido, type Candidato, type Encontrado } from "./buscar";
import type { Pedido } from "./leer-pedido";

type Db = SupabaseClient<Database>;

const FALLO = "No se ha podido leer tu biblioteca. La consulta falló.";

/** Cuántas bajadas de N10 se calculan como mucho (cada una lee la celda). */
export const BAJADAS_MAXIMAS = 5;

/** El nivel de referencia: donde él escribe y desde donde se baja. */
export { NIVEL_DE_REFERENCIA } from "@/lib/library/catalog-scaffold";
import { NIVEL_DE_REFERENCIA } from "@/lib/library/catalog-scaffold";

/** Un peldaño de N10 de una celda, con si es SUYO (`esDelEntrenador`): de lo suyo sale su terreno. */
export interface PeldanoDeLaCelda extends PeldanoComparable {
  suyo: boolean;
}

export interface CandidatosDelPedido {
  candidatos: Candidato[];
  /** Por objetivo, sus peldaños de N10 (para elegir celda y para que la IA no los vea). */
  porObjetivo: Map<string, PeldanoDeLaCelda[]>;
  /**
   * SUS peldaños de N10 de esa disciplina·zona, de todos los objetivos
   * (`esDelEntrenador`): el listón de «más dura que lo suyo» (`dureza.ts`).
   */
  suyosN10?: string[];
  /**
   * En el agua: el ritmo de la zona pedida en N10 (s/100 m), de
   * `level_thresholds` + `zone_definitions` (`ritmoDeLaZonaN10`). `null` si
   * no consta: las salidas pasan entonces solo la horquilla.
   */
  ritmoN10?: number | null;
}

/**
 * El ritmo de la zona en N10 (s/100 m) en el agua, con `zonePaceSecondsPer100`
 * (el mismo cálculo que el guardarraíl de la salida). Lo usa la verificación
 * de las salidas (`violacionesDeLasSalidas`, `verificar.ts`). Una lectura que
 * falla da `null` («no lo sé»), nunca un ritmo inventado: la horquilla sigue
 * comprobándose igual.
 */
export async function ritmoDeLaZonaN10(supabase: Db, disciplinaId: number, levelIdN10: number | null, zona: string): Promise<number | null> {
  if (levelIdN10 == null) return null;
  const [umbral, banda] = await Promise.all([
    supabase.from("level_thresholds").select("z4_pace_seconds").eq("discipline_id", disciplinaId).eq("level_id", levelIdN10).maybeSingle(),
    supabase.from("zone_definitions").select("pct_low, pct_high").eq("discipline_id", disciplinaId).eq("zone_code", zona.toUpperCase()).maybeSingle(),
  ]);
  if (umbral.error || banda.error || !umbral.data || !banda.data) return null;
  return zonePaceSecondsPer100({
    thresholdPaceSeconds: Number(umbral.data.z4_pace_seconds),
    pctLow: Number(banda.data.pct_low),
    pctHigh: Number(banda.data.pct_high),
  });
}

export type Lectura<T> = { ok: true; data: T } | { ok: false; error: string };

export async function leerCandidatos(supabase: Db, pedido: Pedido, nivel: number): Promise<Lectura<CandidatosDelPedido>> {
  if (!pedido.disciplina || !pedido.zona) return { ok: true, data: { candidatos: [], porObjetivo: new Map() } };
  const { data: disc, error: e1 } = await supabase.from("disciplines").select("id").eq("code", pedido.disciplina).maybeSingle();
  if (e1) return { ok: false, error: FALLO };
  if (!disc) return { ok: true, data: { candidatos: [], porObjetivo: new Map() } };
  const { data: zona, error: e2 } = await supabase
    .from("zones")
    .select("id")
    .eq("code", pedido.zona)
    .eq("discipline_id", disc.id)
    .maybeSingle();
  if (e2) return { ok: false, error: FALLO };
  if (!zona) return { ok: true, data: { candidatos: [], porObjetivo: new Map() } };
  const [niv, obj] = await Promise.all([
    supabase.from("athlete_levels").select("id, n"),
    supabase.from("objectives").select("id, code"),
  ]);
  if (niv.error || obj.error) return { ok: false, error: FALLO };
  const nDeLevel = new Map((niv.data ?? []).map((l) => [l.id, l.n]));
  const codigoDeObjetivo = new Map((obj.data ?? []).map((o) => [o.id, o.code]));
  const levels = (niv.data ?? []).filter((l) => l.n === nivel || l.n === NIVEL_DE_REFERENCIA).map((l) => l.id);

  const { data: bloques, error: e3 } = await supabase
    .from("workout_blocks")
    .select("id, objective_id, level_id")
    .eq("discipline_id", disc.id)
    .eq("zone_id", zona.id)
    .in("level_id", levels);
  if (e3) return { ok: false, error: FALLO };
  const bloquePorId = new Map((bloques ?? []).map((b) => [b.id, b]));
  const ids = [...bloquePorId.keys()];
  // Con un segundo bloque en un nivel (segundo-bloque.ts), cada peldaño lleva
  // su NÚMERO en el nivel (#11… el 2): «en su orden» es el de los dos bloques.
  const bloqueN = await bloqueNDeLosNiveles(
    supabase,
    (bloques ?? []).map((b) => ({ id: b.id, nivel: `${b.objective_id}|${b.level_id}` })),
  );
  const numero = (blockId: number, vi: number | null) => (vi == null ? null : posicionEnElNivel(nDelBloque(bloqueN, blockId), vi));
  if (ids.length === 0) return { ok: true, data: { candidatos: [], porObjetivo: new Map() } };

  const { data: filas, error: e4 } = await supabase
    .from("workouts")
    .select("id, block_id, variation_index, description, source")
    .in("block_id", ids)
    .not("variation_index", "is", null);
  if (e4) return { ok: false, error: FALLO };

  const candidatos: Candidato[] = [];
  const porObjetivo = new Map<string, PeldanoDeLaCelda[]>();
  const suyosN10: string[] = [];
  for (const w of filas ?? []) {
    const b = bloquePorId.get(w.block_id);
    if (!b) continue;
    const n = nDeLevel.get(b.level_id) ?? -1;
    const objetivo = codigoDeObjetivo.get(b.objective_id) ?? "";
    const c: Candidato = {
      workout_id: w.id,
      block_id: w.block_id,
      nivel: n,
      variation_index: numero(w.block_id, w.variation_index),
      texto: (w.description ?? "").trim(),
      source: w.source,
      objetivo,
    };
    if (n === nivel) candidatos.push(c);
    if (n === NIVEL_DE_REFERENCIA) {
      const lista = porObjetivo.get(objetivo) ?? [];
      lista.push({ workout_id: w.id, variation_index: c.variation_index!, texto: c.texto, suyo: esDelEntrenador(w.source) });
      porObjetivo.set(objetivo, lista);
      if (esDelEntrenador(w.source) && c.texto) suyosN10.push(c.texto);
    }
  }

  // Las bajadas: celdas sin nada en su nivel, desde los de N10 que encajan.
  if (nivel !== NIVEL_DE_REFERENCIA) {
    const conAlgoEnSuNivel = new Set(candidatos.map((c) => c.objetivo));
    const deReferencia: Candidato[] = (filas ?? [])
      .map((w) => {
        const b = bloquePorId.get(w.block_id)!;
        return {
          workout_id: w.id,
          block_id: w.block_id,
          nivel: nDeLevel.get(b?.level_id ?? -1) ?? -1,
          variation_index: numero(w.block_id, w.variation_index),
          texto: (w.description ?? "").trim(),
          source: w.source,
          objetivo: codigoDeObjetivo.get(b?.objective_id ?? -1) ?? "",
        };
      })
      .filter((c) => c.nivel === NIVEL_DE_REFERENCIA && !conAlgoEnSuNivel.has(c.objetivo));
    const semillas = buscarEnLaBiblioteca(pedido, deReferencia, NIVEL_DE_REFERENCIA)
      .filter((e) => !e.sinTotal)
      .slice(0, BAJADAS_MAXIMAS);
    for (const s of semillas) {
      const r = await generarParaDiezNiveles(s.workout_id!, { supabase, userId: "", modo: "vista_previa" });
      if (!r.ok) return { ok: false, error: r.error };
      const enSuNivel = r.data.niveles.find((x) => x.nivel === nivel);
      if (!enSuNivel?.texto) continue;
      candidatos.push({
        workout_id: null,
        block_id: null,
        nivel,
        variation_index: s.variation_index,
        texto: enSuNivel.texto,
        source: "machine_generated",
        objetivo: s.objetivo,
        bajadoDe: { workout_id: s.workout_id!, nivel: NIVEL_DE_REFERENCIA },
      });
    }
  }
  const ritmoN10 =
    pedido.disciplina === "natacion"
      ? await ritmoDeLaZonaN10(supabase, disc.id, (niv.data ?? []).find((l) => l.n === NIVEL_DE_REFERENCIA)?.id ?? null, pedido.zona)
      : null;
  return { ok: true, data: { candidatos, porObjetivo, suyosN10, ritmoN10 } };
}

/** Buscar = leer los candidatos y ordenarlos. */
export async function buscarPedido(
  supabase: Db,
  pedido: Pedido,
  nivel: number,
): Promise<Lectura<{ encontrados: Encontrado[]; porObjetivo: Map<string, PeldanoDeLaCelda[]>; suyosN10?: string[]; ritmoN10?: number | null }>> {
  const r = await leerCandidatos(supabase, pedido, nivel);
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      encontrados: buscarEnLaBiblioteca(pedido, r.data.candidatos, nivel),
      porObjetivo: r.data.porObjetivo,
      suyosN10: r.data.suyosN10 ?? [],
      ritmoN10: r.data.ritmoN10 ?? null,
    },
  };
}

/**
 * La celda donde se guarda lo que proponga la IA: el objetivo que nombró, el
 * que trae quien lo monta, o la celda de SU terreno (`celdaDelTerreno`: sin
 * «puerto / subida / subiendo / cuesta», su celda de llano — 16-oct: «bici Z4»
 * caía en su celda de puerto, «Activar»); sin peldaños suyos, la celda donde
 * más se escribe esa zona; si no hay ninguna, «Desarrollo».
 */
export function objetivoDelPedido(
  pedido: Pedido,
  porObjetivo: ReadonlyMap<string, readonly (PeldanoComparable & { suyo?: boolean })[]>,
  delAnfitrion?: string | null,
): string {
  if (pedido.objetivo) return pedido.objetivo;
  if (delAnfitrion) return delAnfitrion;
  const suyos = new Map<string, string[]>();
  for (const [o, l] of porObjetivo) suyos.set(o, l.filter((p) => p.suyo === true).map((p) => p.texto));
  const porTerreno = celdaDelTerreno(terrenoDelPedido(pedido.contexto), suyos);
  if (porTerreno) return porTerreno;
  let mejor: string | null = null;
  let max = 0;
  for (const [o, l] of porObjetivo) {
    if (l.length > max) {
      max = l.length;
      mejor = o;
    }
  }
  return mejor ?? "desarrollo_generico";
}
