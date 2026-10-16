/**
 * guardar.ts — GUARDAR EN SU BIBLIOTECA lo que propuso la IA (o la bajada de
 * uno suyo de N10), con «Deshacer» exacto. Propuesta §5-§6; sus decisiones del
 * 16-oct.
 *
 * ── LO QUE ÉL GUARDA ES SUYO ────────────────────────────────────────────────
 * Lo propuesto por la IA que él guarda tal cual se escribe `coach_approved`;
 * lo que corrigió antes de guardar, `coach_authored` — paso a paso, lo decide
 * `origenDelPaso` (`editar-propuesta.ts`) y llega aquí en `origenes`. Las dos
 * cuentan como suyas (`esDelEntrenador`, `version-lineage.ts`) y «Duplicar y
 * progresar» (`progresion-por-orden.ts`) las recorre solas. Lo que no guarda
 * no se escribe nunca. Los otros nueve niveles se escriben con la cadena de siempre
 * (`generarParaDiezNiveles`, `machine_generated`), en el MISMO paso, y el
 * mismo «Deshacer» los quita.
 *
 * ── LA ESCALERA, CONTIGUA Y EN SU ORDEN ─────────────────────────────────────
 * Los pasos llegan en su orden de guardado (descarga, base, +1…;
 * `escalera-del-bloque.ts`) y se escriben al final de la espina, seguidos
 * («nuevo» = último + 1). Si no caben en el bloque del nivel:
 *   · un paso suelto en el primer bloque: la regla del tope de diez de siempre
 *     (`escribirSemillaDelPlan`: sustituye a uno de máquina libre);
 *   · si no hay sitio (o es una escalera): SEGUNDO BLOQUE (`segundo-bloque.ts`)
 *     — y sin su migración se NIEGA antes de escribir nada.
 *
 * ── EL MISMO LECTOR QUE LO QUE ÉL ESCRIBE ───────────────────────────────────
 * Cada paso pasa por `leerEntreno` antes de escribirse (como
 * `escribirSemillaDelPlan` con lo que él teclea en el panel): se guarda la
 * principal leída, y las filas salen de `escribirPeldanoCore`, la puerta de
 * todas las escrituras de peldaños —mismas columnas que uno escrito a mano;
 * solo cambian `source` y, si hay contexto, `execution_notes`—.
 *
 * ── EL CONTEXTO, APARTE ─────────────────────────────────────────────────────
 * La principal se guarda sola (el lector la lee entera); el contexto
 * («subiendo puerto») va a `workouts.execution_notes`, como en su TP.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts`. Recibe el cliente
 * (RLS del entrenador). Probado contra Postgres en memoria con las migraciones
 * reales (`guardar.test.ts`).
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { deshacerPeldanoCore, escribirPeldanoCore, type PeldanoEscrito } from "@/lib/library/catalog-cell-core";
import { leerCeldaDerivable, type CeldaDeBase, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { planearDiezNiveles, type NivelPlaneado } from "@/lib/library/derivar/diez-niveles";
import { buscarDuplicado } from "@/lib/library/firma-exacta";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import {
  deshacerDiezNiveles,
  deshacerDiezNivelesSchema,
  escribirSemillaDelPlan,
  generarParaDiezNiveles,
  type DeshacerDiezNiveles,
} from "@/lib/library/generar-diez-niveles";
import {
  BLOQUES_MAXIMOS,
  FALTA_MIGRACION_SEGUNDO_BLOQUE,
  bloquesDeLaCelda,
  celdaDelBloque,
  type BloqueDeLaCelda,
} from "@/lib/library/segundo-bloque";
import { deshacerSustituciones, peldanoEscritoSchema, sustitucionSchema, type Sustitucion } from "@/lib/library/sustituir-peldano";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import type { WorkoutSource } from "@/lib/library/version-lineage";
import { ORIGEN_DE_LO_APROBADO } from "./editar-propuesta";

type Db = SupabaseClient<Database>;

/** Lo que la IA propone y él guarda sin tocar: suyo (su decisión del 16-oct). Lo corregido, `ORIGEN_DE_LO_EDITADO`. */
export const ORIGEN_DE_LO_GUARDADO: WorkoutSource = ORIGEN_DE_LO_APROBADO;

/** Lo que se guarda: los pasos en su orden y, uno por paso, con qué origen (sin él, aprobado). */
interface EntradaDeGuardar {
  coord: CoordenadaDeCelda;
  nivel: number;
  pasos: readonly string[];
  /** Uno por paso, alineado con `pasos`; sin él (o sin el suyo), `ORIGEN_DE_LO_GUARDADO`. */
  origenes?: readonly WorkoutSource[] | null;
  contexto: string | null;
  bajar?: boolean;
}

/** Un paso a escribir con su origen. */
interface PasoAGuardar {
  /** La principal leída: lo que se escribe. */
  texto: string;
  /** Lo que llegó (para «ya lo tienes»: el lector puede quedarse con una parte). */
  escrito: string;
  origen: WorkoutSource;
}

/* ========================================================================== */
/* Tipos                                                                        */
/* ========================================================================== */

export interface DeshacerPropuesta {
  zona: string;
  /** Lo escrito en su nivel, en el orden en que se escribió. */
  semillas: PeldanoEscrito[];
  /** Si el paso suelto entró en el sitio de uno de máquina. */
  sustitucion: Sustitucion | null;
  /** Los otros niveles, uno por semilla. */
  bajadas: DeshacerDiezNiveles[];
}

export const deshacerPropuestaSchema = z.object({
  zona: z.string().regex(/^Z[1-8]$/),
  semillas: z.array(peldanoEscritoSchema).max(10),
  sustitucion: sustitucionSchema.nullable(),
  bajadas: z.array(deshacerDiezNivelesSchema).max(10),
});

export interface PropuestaGuardada {
  nivel: number;
  /** 1 = el bloque de siempre; 2+ = se abrió otro. */
  bloque_n: number;
  abrio_bloque: boolean;
  escritos: Array<{ workout_id: number; variation_index: number; block_id: number; texto: string }>;
  deshacer: DeshacerPropuesta;
}

export type ResultadoGuardar = { ok: true; data: PropuestaGuardada } | { ok: false; error: string; deshecho?: boolean };

/* ========================================================================== */
/* El bloque donde va                                                           */
/* ========================================================================== */

type Destino =
  | { tipo: "legado"; libres: number } // sin la migración: el único bloque del nivel
  | { tipo: "bloque"; n: number; abre: boolean };

function libresEn(celda: CeldaDeBase, nivel: number): number {
  return TOPE_ESPINA - celda.peldanos.filter((p) => p.nivel === nivel).length;
}

/** El bloque más alto del nivel (con la migración). */
function ultimoBloque(bloques: readonly BloqueDeLaCelda[], levelId: number): number {
  return bloques.filter((b) => b.level_id === levelId).reduce((m, b) => Math.max(m, b.bloque_n), 1);
}

/* ========================================================================== */
/* Guardar                                                                      */
/* ========================================================================== */

/**
 * Guarda los `pasos` (en su orden) en el nivel `nivel` de la celda y, si
 * `bajar`, los lleva a los otros nueve. Todo o nada: un fallo a medias deshace
 * lo escrito.
 */
export async function guardarPropuesta(supabase: Db, userId: string, entrada: EntradaDeGuardar): Promise<ResultadoGuardar> {
  // Cada paso lo lee el lector de la biblioteca (`leerEntreno`), el mismo que
  // `escribirSemillaDelPlan` aplica a lo que él escribe a mano: se guarda SU
  // principal leída, en la notación en que la biblioteca la escribe. Antes, la
  // escalera iba cruda a `escribirPeldanoCore` y un paso suelto, leído.
  const pasos: PasoAGuardar[] = [];
  for (const [i, p] of entrada.pasos.entries()) {
    const lectura = leerEntreno(p, entrada.coord.discipline_code);
    if (lectura.estado === "vacio") continue;
    if (lectura.estado === "varios") return { ok: false, error: `Hay ${lectura.cuantos} entrenos en «${p.trim()}»: escribe uno por paso.` };
    pasos.push({ texto: lectura.principal, escrito: p.trim(), origen: entrada.origenes?.[i] ?? ORIGEN_DE_LO_GUARDADO });
  }
  if (pasos.length === 0) return { ok: false, error: "No hay nada que guardar." };
  if (pasos.length > TOPE_ESPINA) return { ok: false, error: `Una escalera lleva como mucho ${TOPE_ESPINA} peldaños.` };
  const { coord, nivel } = entrada;

  const leida = await leerCeldaDerivable(supabase, coord);
  if (!leida.ok) return leida;
  const bloques = await bloquesDeLaCelda(supabase, leida.data.ids);
  if (!bloques.ok) return bloques;
  const levelId = leida.data.niveles.find((n) => n.nivel === nivel)?.level_id;
  if (levelId == null) return { ok: false, error: "Nivel no válido." };

  // «Ya lo tienes»: ninguno de los pasos puede ser ya un peldaño del nivel (en
  // ningún bloque). La búsqueda lo habría encontrado.
  const delNivel = leida.data.peldanos.filter((p) => p.nivel === nivel);
  for (const { texto, escrito } of pasos) {
    const dup =
      buscarDuplicado(escrito, null, delNivel, coord.discipline_code, coord.zone_code) ??
      buscarDuplicado(texto, null, delNivel, coord.discipline_code, coord.zone_code);
    if (dup) return { ok: false, error: `Ya lo tienes en N${nivel} como #${dup.variation_index}: «${dup.texto}».` };
  }

  // ── El destino ──────────────────────────────────────────────────────────
  let destino: Destino;
  if (bloques.data == null) {
    destino = { tipo: "legado", libres: libresEn(leida.data, nivel) };
  } else {
    const n = ultimoBloque(bloques.data, levelId);
    const libres = libresEn(celdaDelBloque(leida.data, bloques.data, n), nivel);
    destino = libres >= pasos.length || (pasos.length === 1 && n === 1) ? { tipo: "bloque", n, abre: false } : { tipo: "bloque", n: n + 1, abre: true };
    if (destino.n > BLOQUES_MAXIMOS) return { ok: false, error: `N${nivel} ya tiene ${BLOQUES_MAXIMOS} bloques.` };
  }
  if (destino.tipo === "legado" && destino.libres < pasos.length && pasos.length > 1) {
    return { ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE };
  }

  const deshacer: DeshacerPropuesta = { zona: coord.zone_code, semillas: [], sustitucion: null, bajadas: [] };
  const fallar = async (error: string): Promise<ResultadoGuardar> => {
    const r = await deshacerPropuesta(supabase, deshacer);
    return { ok: false, error: r.ok ? `${error} No ha quedado nada escrito.` : `${error} Y al deshacer: ${r.error}`, deshecho: r.ok };
  };

  const escritos: PropuestaGuardada["escritos"] = [];
  const bloqueN = destino.tipo === "bloque" ? destino.n : undefined;

  if (pasos.length === 1 && (destino.tipo === "legado" || !destino.abre)) {
    // Un paso suelto: la regla del tope de diez de siempre.
    const r = await escribirSemillaDelPlan(supabase, userId, coord, nivel, pasos[0]!.texto, pasos[0]!.origen, undefined, bloqueN);
    if (!r.ok) {
      // Lleno de los suyos: segundo bloque (con la migración) o se niega.
      if (!r.nivel_lleno) return { ok: false, error: r.error };
      if (bloques.data == null) return { ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE };
      return guardarEnBloque(supabase, userId, entrada, pasos, (bloqueN ?? 1) + 1, true);
    }
    deshacer.semillas.push(r.data);
    if (r.sustitucion) deshacer.sustitucion = r.sustitucion;
    escritos.push({ workout_id: r.data.workout_id, variation_index: r.data.variation_index, block_id: r.data.block_id, texto: pasos[0]!.texto });
  } else {
    return guardarEnBloque(supabase, userId, entrada, pasos, bloqueN, destino.tipo === "bloque" && destino.abre);
  }

  return terminar(supabase, userId, entrada, deshacer, escritos, bloqueN ?? 1, false, fallar);
}

/** Escribe la escalera seguida en el bloque `bloqueN` (o en el único, sin la migración). */
async function guardarEnBloque(
  supabase: Db,
  userId: string,
  entrada: { coord: CoordenadaDeCelda; nivel: number; contexto: string | null; bajar?: boolean },
  pasos: readonly PasoAGuardar[],
  bloqueN: number | undefined,
  abre: boolean,
): Promise<ResultadoGuardar> {
  if (bloqueN != null && bloqueN > BLOQUES_MAXIMOS) return { ok: false, error: `N${entrada.nivel} ya tiene ${BLOQUES_MAXIMOS} bloques.` };
  const deshacer: DeshacerPropuesta = { zona: entrada.coord.zone_code, semillas: [], sustitucion: null, bajadas: [] };
  const fallar = async (error: string): Promise<ResultadoGuardar> => {
    const r = await deshacerPropuesta(supabase, deshacer);
    return { ok: false, error: r.ok ? `${error} No ha quedado nada escrito.` : `${error} Y al deshacer: ${r.error}`, deshecho: r.ok };
  };
  const escritos: PropuestaGuardada["escritos"] = [];
  for (const { texto: t, origen } of pasos) {
    const r = await escribirPeldanoCore(
      supabase,
      userId,
      { ...entrada.coord, level_n: entrada.nivel },
      "nuevo",
      t,
      origen,
      bloqueN != null ? { bloqueN } : undefined,
    );
    if (!r.ok) return fallar(r.error);
    deshacer.semillas.push(r.data);
    escritos.push({ workout_id: r.data.workout_id, variation_index: r.data.variation_index, block_id: r.data.block_id, texto: t });
  }
  return terminar(supabase, userId, entrada, deshacer, escritos, bloqueN ?? 1, abre, fallar);
}

/** El contexto a sus notas y, si se pide, los otros nueve niveles. */
async function terminar(
  supabase: Db,
  userId: string,
  entrada: { nivel: number; contexto: string | null; bajar?: boolean },
  deshacer: DeshacerPropuesta,
  escritos: PropuestaGuardada["escritos"],
  bloqueN: number,
  abre: boolean,
  fallar: (e: string) => Promise<ResultadoGuardar>,
): Promise<ResultadoGuardar> {
  const contexto = entrada.contexto?.trim();
  if (contexto) {
    const { error } = await supabase
      .from("workouts")
      .update({ execution_notes: contexto })
      .in("id", escritos.map((e) => e.workout_id));
    if (error) return fallar("No se ha podido guardar el contexto.");
  }
  if (entrada.bajar !== false) {
    for (const e of escritos) {
      const r = await generarParaDiezNiveles(e.workout_id, { supabase, userId, modo: "escribir" });
      if (!r.ok) return fallar(r.error);
      if (r.data.deshacer) deshacer.bajadas.push(r.data.deshacer);
    }
  }
  return { ok: true, data: { nivel: entrada.nivel, bloque_n: bloqueN, abrio_bloque: abre, escritos, deshacer } };
}

/** Deshace `guardarPropuesta`: los otros niveles y después lo suyo, en orden inverso. */
export async function deshacerPropuesta(supabase: Db, d: DeshacerPropuesta): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const b of [...d.bajadas].reverse()) {
    const r = await deshacerDiezNiveles(supabase, b);
    if (!r.ok) return r;
  }
  if (d.sustitucion) {
    const r = await deshacerSustituciones(supabase, [d.sustitucion], d.zona);
    if (!r.ok) return r;
    return { ok: true };
  }
  for (const s of [...d.semillas].reverse()) {
    const r = await deshacerPeldanoCore(supabase, s, d.zona);
    if (!r.ok) return { ok: false, error: r.error };
  }
  return { ok: true };
}

/* ========================================================================== */
/* Cómo le queda a cada nivel (vista previa, sin escribir)                      */
/* ========================================================================== */

export interface NivelDeLaPropuesta {
  nivel: number;
  texto: string | null;
}

/**
 * Lo que la cadena de los diez niveles escribiría para `texto` en N`nivel`,
 * sin escribir nada: la tabla «cómo le queda a cada nivel» de una propuesta.
 * Se planea sobre el PRIMER bloque de la celda (su volumen por nivel) con el
 * sitio de la semilla libre en todos.
 */
export async function nivelesDeLaPropuesta(
  supabase: Db,
  coord: CoordenadaDeCelda,
  nivel: number,
  texto: string,
): Promise<{ ok: true; data: NivelDeLaPropuesta[] } | { ok: false; error: string }> {
  const leida = await leerCeldaDerivable(supabase, coord);
  if (!leida.ok) return leida;
  const bloques = await bloquesDeLaCelda(supabase, leida.data.ids);
  if (!bloques.ok) return bloques;
  const celda = bloques.data ? celdaDelBloque(leida.data, bloques.data, 1) : leida.data;
  const plan: NivelPlaneado[] = planearDiezNiveles(
    contextoDeCelda(celda),
    { nivel, variation_index: TOPE_ESPINA, texto, workout_id: null },
    () => ({ ocupante: null, nivelBloqueado: false }),
  );
  return { ok: true, data: plan.map((p) => ({ nivel: p.nivel, texto: p.texto })).sort((a, b) => a.nivel - b.nivel) };
}
