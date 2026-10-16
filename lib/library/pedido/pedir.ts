/**
 * pedir.ts — EL FLUJO de «Pide un entreno» en el servidor, de punta a punta:
 * leer el pedido (reglas) → buscar en su biblioteca → y SOLO si no encaja nada,
 * UNA propuesta de la IA (con su reintento, `lib/ai/pedido-de-entreno.ts`) y la
 * tabla de cómo le queda a cada nivel. Propuesta §1-§6.
 *
 * NO DUPLICA LLAMADAS: `proponer` vuelve a buscar antes de llamar. Lo que él
 * guardó de una propuesta anterior está en su biblioteca y la MISMA búsqueda lo
 * devuelve («encontrado»), así que el mismo pedido no vuelve a la IA. Sin
 * tabla nueva (§6).
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts`. La llamada a la IA se
 * inyecta (`deps.proponer`) para que los tests no toquen ningún proveedor.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { proponerEntreno, type EntradaDelPedido, type ResultadoDelPedido } from "@/lib/ai/pedido-de-entreno";
import type { PatronDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { Encontrado } from "./buscar";
import { buscarPedido, objetivoDelPedido, NIVEL_DE_REFERENCIA } from "./buscar-queries";
import { peldanosDelBloque, semanasDelBloque } from "./escalera-del-bloque";
import { nivelesDeLaPropuesta, type NivelDeLaPropuesta } from "./guardar";
import { leerPedido, type Pedido } from "./leer-pedido";
import { lineasDeLaSesion } from "./marco";

type Db = SupabaseClient<Database>;

/** El bloque en el que cae la sesión (lo trae quien lo monta). */
export interface BloqueDelPedido {
  /** Semana del bloque (1 = la primera: se pide también la escalera). */
  semana: number;
  semanas: number;
  patron: PatronDeDescarga | null;
}

export interface EntradaDePedir {
  texto: string;
  /** Nivel del atleta; sin atleta, 10 (él siempre elige en N10). */
  nivel?: number | null;
  disciplina?: DisciplineCode | null;
  /** La zona si quien lo monta ya la sabe (el pop-up con la zona elegida). */
  zona?: string | null;
  /** El objetivo de la celda si quien lo monta lo sabe. */
  objetivo?: string | null;
  bloque?: BloqueDelPedido | null;
}

export interface ResultadoDeBuscar {
  pedido: Pedido;
  nivel: number;
  encontrados: Encontrado[];
}

export type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

function nivelDe(e: EntradaDePedir): number {
  const n = e.nivel ?? NIVEL_DE_REFERENCIA;
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : NIVEL_DE_REFERENCIA;
}

/** Leer y buscar. Sin IA. */
export async function buscar(supabase: Db, e: EntradaDePedir): Promise<Resultado<ResultadoDeBuscar>> {
  const pedido = leerPedido(e.texto, { disciplina: e.disciplina ?? null, zona: e.zona ?? null });
  const nivel = nivelDe(e);
  if (pedido.falta.includes("disciplina") || pedido.falta.includes("zona")) {
    return { ok: true, data: { pedido, nivel, encontrados: [] } };
  }
  const r = await buscarPedido(supabase, pedido, nivel);
  if (!r.ok) return r;
  return { ok: true, data: { pedido, nivel, encontrados: r.data.encontrados } };
}

export interface PropuestaParaEnsenar {
  objetivo: string;
  /** Siempre en N10: «él elige siempre en el nivel 10». */
  nivel: number;
  principal: string;
  contexto: string | null;
  /** La sesión entera, una parte por línea. */
  lineas: string[];
  /** En su orden de guardado (descarga, base, +1…); solo la base si no hay escalera. */
  pasos: Array<{ papel: "descarga" | "base" | "carga"; texto: string; etiqueta: string | null }>;
  /** Cómo le queda a cada nivel (la base). */
  niveles: NivelDeLaPropuesta[];
  ok: boolean;
  violaciones: string[];
  costeUsd: number | null;
}

export type ResultadoDeProponer =
  | { tipo: "encontrado"; busqueda: ResultadoDeBuscar }
  | { tipo: "propuesto"; busqueda: ResultadoDeBuscar; propuesta: PropuestaParaEnsenar }
  | { tipo: "fallo"; busqueda: ResultadoDeBuscar; error: string; propuesta: PropuestaParaEnsenar | null };

export interface DependenciasDePedir {
  proponer?: (entrada: EntradaDelPedido) => Promise<ResultadoDelPedido>;
}

/**
 * Proponer con la IA. Vuelve a buscar: si ya encaja algo (también lo que él
 * guardó de una propuesta anterior), lo devuelve y NO llama.
 */
export async function proponer(
  supabase: Db,
  e: EntradaDePedir,
  deps: DependenciasDePedir & { userId?: string | null } = {},
): Promise<Resultado<ResultadoDeProponer>> {
  const pedido = leerPedido(e.texto, { disciplina: e.disciplina ?? null, zona: e.zona ?? null });
  const nivelDelAtleta = nivelDe(e);
  if (!pedido.disciplina || !pedido.zona) return { ok: false, error: "Di el deporte y la zona." };
  const b = await buscarPedido(supabase, pedido, nivelDelAtleta);
  if (!b.ok) return b;
  const busqueda: ResultadoDeBuscar = { pedido, nivel: nivelDelAtleta, encontrados: b.data.encontrados };
  if (b.data.encontrados.some((x) => !x.sinTotal)) return { ok: true, data: { tipo: "encontrado", busqueda } };

  // La celda de lo propuesto, siempre en N10.
  const objetivo = objetivoDelPedido(pedido, b.data.porObjetivo, e.objetivo);
  const nivel = NIVEL_DE_REFERENCIA;
  const semanaUno = e.bloque != null && e.bloque.semana === 1;
  const entrada: EntradaDelPedido = {
    pedido,
    nivel,
    peldanosDeLaCelda: b.data.porObjetivo.get(objetivo) ?? [],
    bloque: semanaUno
      ? { semanas: e.bloque!.semanas, patron: e.bloque!.patron, pide: peldanosDelBloque(semanasDelBloque(e.bloque!.semanas, e.bloque!.patron)) }
      : null,
  };
  const r = await (deps.proponer ?? ((x) => proponerEntreno(x, { supabase, userId: deps.userId ?? null })))(entrada);
  if (!r.propuesta) return { ok: true, data: { tipo: "fallo", busqueda, error: r.ok ? "" : r.error, propuesta: null } };

  const p = r.propuesta;
  const niveles = await nivelesDeLaPropuesta(
    supabase,
    { discipline_code: pedido.disciplina, zone_code: pedido.zona, objective_code: objetivo },
    nivel,
    p.principal,
  );
  const ensenar: PropuestaParaEnsenar = {
    objetivo,
    nivel,
    principal: p.principal,
    contexto: p.contexto,
    lineas: p.verificacion.marco ? lineasDeLaSesion(p.verificacion.marco, p.principal, p.contexto) : [p.principal],
    pasos: p.escalera
      ? p.escalera.orden.map((x) => ({ papel: x.papel, texto: x.texto, etiqueta: x.etiqueta }))
      : [{ papel: "base", texto: p.principal, etiqueta: null }],
    niveles: niveles.ok ? niveles.data : [],
    ok: r.ok,
    violaciones: p.violaciones,
    costeUsd: r.costeUsd,
  };
  if (!r.ok) return { ok: true, data: { tipo: "fallo", busqueda, error: r.error, propuesta: ensenar } };
  return { ok: true, data: { tipo: "propuesto", busqueda, propuesta: ensenar } };
}
