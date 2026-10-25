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
 * ── LO QUE ÉL VE ES LO QUE SE GUARDA ────────────────────────────────────────
 * Dónde entra cada paso lo decide UNA función (`sitioDeLaPropuesta`), y la
 * tabla «cómo le queda a cada nivel» (`nivelesDeLaEscalera`) se planea en ese
 * sitio, con lo que hay en él en cada nivel y con la MISMA cadena que escribe
 * (`planearEnSuBloque`). Al guardar, lo que la cadena no escribió en algún
 * nivel (sin derivada, suyo, de máquina, candado, ya estaba) vuelve en
 * `sinEscribir`, por paso.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts` y `pedir.ts` (la tabla). Recibe el cliente
 * (RLS del entrenador). Probado contra Postgres en memoria con las migraciones
 * reales (`guardar.test.ts`).
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { deshacerPeldanoCore, escribirPeldanoCore, type PeldanoEscrito } from "@/lib/library/catalog-cell-core";
import { leerCeldaDerivable, type CeldaDeBase, type CoordenadaDeCelda, type PeldanoDeBase } from "@/lib/library/derivar/celda-queries";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { planearDiezNiveles, type AccionDeNivel, type NivelPlaneado } from "@/lib/library/derivar/diez-niveles";
import { buscarDuplicado } from "@/lib/library/firma-exacta";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import {
  deshacerDiezNiveles,
  deshacerDiezNivelesSchema,
  escribirSemillaDelPlan,
  generarParaDiezNiveles,
  planearEnSuBloque,
  ORIGEN_DE_LAS_DERIVADAS,
  type DeshacerDiezNiveles,
  type NivelGenerado,
} from "@/lib/library/generar-diez-niveles";
import {
  BLOQUES_MAXIMOS,
  FALTA_MIGRACION_SEGUNDO_BLOQUE,
  bloquesDeLaCelda,
  celdaDelBloque,
  posicionEnElNivel,
  type BloqueDeLaCelda,
} from "@/lib/library/segundo-bloque";
import {
  deshacerSustituciones,
  peldanoEscritoSchema,
  peldanosEnUso,
  sustitucionSchema,
  type Sustitucion,
} from "@/lib/library/sustituir-peldano";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import { esDelEntrenador, type WorkoutSource } from "@/lib/library/version-lineage";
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
  /**
   * Por paso, los otros niveles en los que su derivada NO se escribió y por
   * qué: la cadena no encontró paso, ya había uno suyo, uno de máquina, un
   * candado, o ese texto ya era otro peldaño del nivel. Vacío con `bajar: false`.
   */
  sinEscribir: Array<{ texto: string; variation_index: number; niveles: NivelSinEscribir[] }>;
}

export interface NivelSinEscribir {
  nivel: number;
  motivo: Exclude<AccionDeNivel, "semilla" | "escribir"> | "duplicado";
}

/** Los niveles de una cadena escrita que se quedaron sin su derivada. */
export function nivelesSinEscribir(niveles: readonly NivelGenerado[]): NivelSinEscribir[] {
  return niveles.flatMap((n): NivelSinEscribir[] => {
    if (n.accion === "semilla" || n.escrito) return [];
    if (n.duplicado) return [{ nivel: n.nivel, motivo: "duplicado" }];
    return n.accion === "escribir" ? [] : [{ nivel: n.nivel, motivo: n.accion }];
  });
}

export type ResultadoGuardar = { ok: true; data: PropuestaGuardada } | { ok: false; error: string; deshecho?: boolean };

/* ========================================================================== */
/* El bloque donde va                                                           */
/* ========================================================================== */

function libresEn(celda: CeldaDeBase, nivel: number): number {
  return TOPE_ESPINA - celda.peldanos.filter((p) => p.nivel === nivel).length;
}

/** El bloque más alto del nivel (con la migración). */
function ultimoBloque(bloques: readonly BloqueDeLaCelda[], levelId: number): number {
  return bloques.filter((b) => b.level_id === levelId).reduce((m, b) => Math.max(m, b.bloque_n), 1);
}

/**
 * DÓNDE ENTRA una propuesta de `cuantos` pasos en N`nivel`: en qué bloque, en
 * qué `variation_index` de ese bloque cada paso y, si es un paso suelto en un
 * nivel lleno, a qué peldaño de máquina sustituye. UNA función para guardar y
 * para la vista previa (`nivelesDeLaEscalera`): la tabla «cómo le queda a cada
 * nivel» se planea en el MISMO sitio en que se guarda, con lo que de verdad hay
 * en ese sitio en cada nivel. Antes la vista previa planeaba en el #10 con
 * todo libre, y la regla «su paso en esta columna» leía su columna 10.
 *
 * Las reglas son las de la escritura: un paso suelto en el primer bloque sigue
 * la del tope de diez (`escribirSemillaDelPlan`: el siguiente libre o, lleno,
 * el de máquina libre de índice más alto); si no cabe (o es una escalera que no
 * cabe), el bloque siguiente (`segundo-bloque.ts`), y sin su migración se niega.
 */
export interface SitioDeLaPropuesta {
  /** El bloque del nivel; `undefined` sin la migración del segundo bloque. */
  bloqueN: number | undefined;
  abre: boolean;
  /** El `variation_index` (dentro de su bloque) de cada paso, en su orden. */
  indices: number[];
  /** El peldaño de máquina que sustituye un paso suelto en un nivel lleno. */
  sustituye: PeldanoDeBase | null;
}

export async function sitioDeLaPropuesta(
  supabase: Db,
  celda: CeldaDeBase,
  bloques: readonly BloqueDeLaCelda[] | null,
  nivel: number,
  cuantos: number,
): Promise<{ ok: true; data: SitioDeLaPropuesta } | { ok: false; error: string }> {
  const levelId = celda.niveles.find((n) => n.nivel === nivel)?.level_id;
  if (levelId == null) return { ok: false, error: "Nivel no válido." };
  const abrir = (bloqueN: number): { ok: true; data: SitioDeLaPropuesta } | { ok: false; error: string } =>
    bloqueN > BLOQUES_MAXIMOS
      ? { ok: false, error: `N${nivel} ya tiene ${BLOQUES_MAXIMOS} bloques.` }
      : { ok: true, data: { bloqueN, abre: true, indices: Array.from({ length: cuantos }, (_, i) => i + 1), sustituye: null } };

  let bloqueN: number | undefined;
  if (bloques == null) {
    if (libresEn(celda, nivel) < cuantos && cuantos > 1) return { ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE };
  } else {
    const n = ultimoBloque(bloques, levelId);
    const libres = libresEn(celdaDelBloque(celda, bloques, n), nivel);
    if (!(libres >= cuantos || (cuantos === 1 && n === 1))) return abrir(n + 1);
    bloqueN = n;
  }
  const delNivel = (bloques ? celdaDelBloque(celda, bloques, bloqueN!) : celda).peldanos.filter((p) => p.nivel === nivel);
  if (delNivel.length < TOPE_ESPINA) {
    // «nuevo» = el último de la espina + 1 (`escribirPeldanoCore`).
    const ultimo = delNivel.reduce((m, p) => Math.max(m, p.variation_index), 0);
    return { ok: true, data: { bloqueN, abre: false, indices: Array.from({ length: cuantos }, (_, i) => ultimo + 1 + i), sustituye: null } };
  }
  // Un paso suelto en el primer bloque lleno: el de máquina libre de índice más alto.
  const maquina = delNivel.filter((p) => !esDelEntrenador(p.source));
  const uso = await peldanosEnUso(supabase, delNivel.map((p) => p.workout_id));
  if (!uso.ok) return uso;
  const elegido = maquina
    .filter((p) => !uso.data.has(p.workout_id) && !p.peldano_locked)
    .sort((a, b) => b.variation_index - a.variation_index)[0];
  if (elegido) return { ok: true, data: { bloqueN, abre: false, indices: [elegido.variation_index], sustituye: elegido } };
  // Lleno de los suyos (o en uso): el bloque siguiente, o se niega sin la migración.
  if (bloques == null) return { ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE };
  return abrir((bloqueN ?? 1) + 1);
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
  if (!leida.data.niveles.some((n) => n.nivel === nivel)) return { ok: false, error: "Nivel no válido." };

  // «Ya lo tienes»: ninguno de los pasos puede ser ya un peldaño del nivel (en
  // ningún bloque). La búsqueda lo habría encontrado.
  const delNivel = leida.data.peldanos.filter((p) => p.nivel === nivel);
  for (const { texto, escrito } of pasos) {
    const dup =
      buscarDuplicado(escrito, null, delNivel, coord.discipline_code, coord.zone_code) ??
      buscarDuplicado(texto, null, delNivel, coord.discipline_code, coord.zone_code);
    if (dup) return { ok: false, error: `Ya lo tienes en N${nivel} como #${dup.variation_index}: «${dup.texto}».` };
  }

  // ── El sitio: el mismo en que planea la vista previa ────────────────────
  const sitio = await sitioDeLaPropuesta(supabase, leida.data, bloques.data, nivel, pasos.length);
  if (!sitio.ok) return sitio;
  const { bloqueN, abre, sustituye } = sitio.data;

  if (pasos.length > 1 || abre) return guardarEnBloque(supabase, userId, entrada, pasos, bloqueN, abre);

  const deshacer: DeshacerPropuesta = { zona: coord.zone_code, semillas: [], sustitucion: null, bajadas: [] };
  const fallar = async (error: string): Promise<ResultadoGuardar> => {
    const r = await deshacerPropuesta(supabase, deshacer);
    return { ok: false, error: r.ok ? `${error} No ha quedado nada escrito.` : `${error} Y al deshacer: ${r.error}`, deshecho: r.ok };
  };
  // Un paso suelto: la regla del tope de diez de siempre, en el sitio decidido.
  const r = await escribirSemillaDelPlan(supabase, userId, coord, nivel, pasos[0]!.texto, pasos[0]!.origen, sustituye?.workout_id, bloqueN);
  if (!r.ok) {
    // Se llenó entre la lectura y la escritura: segundo bloque (con la migración) o se niega.
    if (!r.nivel_lleno) return { ok: false, error: r.error };
    if (bloques.data == null) return { ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE };
    return guardarEnBloque(supabase, userId, entrada, pasos, (bloqueN ?? 1) + 1, true);
  }
  deshacer.semillas.push(r.data);
  if (r.sustitucion) deshacer.sustitucion = r.sustitucion;
  const escritos: PropuestaGuardada["escritos"] = [
    { workout_id: r.data.workout_id, variation_index: r.data.variation_index, block_id: r.data.block_id, texto: pasos[0]!.texto },
  ];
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
  const sinEscribir: PropuestaGuardada["sinEscribir"] = [];
  if (entrada.bajar !== false) {
    for (const e of escritos) {
      const r = await generarParaDiezNiveles(e.workout_id, { supabase, userId, modo: "escribir" });
      if (!r.ok) return fallar(r.error);
      if (r.data.deshacer) deshacer.bajadas.push(r.data.deshacer);
      const niveles = nivelesSinEscribir(r.data.niveles);
      if (niveles.length > 0) sinEscribir.push({ texto: e.texto, variation_index: e.variation_index, niveles });
    }
  }
  return { ok: true, data: { nivel: entrada.nivel, bloque_n: bloqueN, abrio_bloque: abre, escritos, deshacer, sinEscribir } };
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

/** Ids de mentira de lo que aún no está escrito (la vista previa no escribe). */
const SIN_ESCRIBIR = -1;

/**
 * Lo que la cadena de los diez niveles escribiría para `texto` en N`nivel`,
 * sin escribir nada: la tabla «cómo le queda a cada nivel» de una propuesta.
 * Si `texto` es un paso de una escalera, `escalera` son todos sus pasos en su
 * orden de guardado (descarga, base, +1…): ocupan sitios seguidos y la cadena
 * de los anteriores se escribe antes que la suya.
 */
export async function nivelesDeLaPropuesta(
  supabase: Db,
  coord: CoordenadaDeCelda,
  nivel: number,
  texto: string,
  escalera?: readonly string[] | null,
): Promise<{ ok: true; data: NivelDeLaPropuesta[] } | { ok: false; error: string }> {
  const pasos = escalera && escalera.some((t) => t.trim() === texto.trim()) ? escalera : [texto];
  const r = await nivelesDeLaEscalera(supabase, coord, nivel, pasos);
  if (!r.ok) return r;
  return { ok: true, data: r.data[pasos.findIndex((t) => t.trim() === texto.trim())]! };
}

/**
 * La tabla de cada paso de una propuesta (en su orden de guardado), planeada
 * como se GUARDA: en el sitio que decide `sitioDeLaPropuesta`, con lo que hay
 * en ese sitio en cada nivel, sobre la celda como queda tras escribir los
 * pasos y, de paso en paso, lo que la cadena de los anteriores escribe
 * (`terminar`). La cadena es `planearEnSuBloque`, la misma que escribe.
 * Si guardar se negaría (nivel lleno sin la migración, o sin bloques), no hay
 * sitio que enseñar: se planea en una columna nueva y libre del primer bloque.
 */
export async function nivelesDeLaEscalera(
  supabase: Db,
  coord: CoordenadaDeCelda,
  nivel: number,
  textos: readonly string[],
): Promise<{ ok: true; data: NivelDeLaPropuesta[][] } | { ok: false; error: string }> {
  // Lo que se escribe es la principal leída, como en `guardarPropuesta`.
  const pasos = textos.map((t) => {
    const l = leerEntreno(t, coord.discipline_code);
    return l.estado === "uno" ? l.principal : t.trim();
  });
  const leida = await leerCeldaDerivable(supabase, coord);
  if (!leida.ok) return leida;
  const bloques = await bloquesDeLaCelda(supabase, leida.data.ids);
  if (!bloques.ok) return bloques;
  const tabla = (plan: readonly NivelPlaneado[]) =>
    plan.map((p) => ({ nivel: p.nivel, texto: p.texto })).sort((a, b) => a.nivel - b.nivel);

  const sitio = await sitioDeLaPropuesta(supabase, leida.data, bloques.data, nivel, pasos.length);
  if (!sitio.ok) {
    const celda = bloques.data ? celdaDelBloque(leida.data, bloques.data, 1) : leida.data;
    const ctx = contextoDeCelda(celda);
    const libre = () => ({ ocupante: null, nivelBloqueado: false });
    return { ok: true, data: pasos.map((t) => tabla(planearDiezNiveles(ctx, { nivel, variation_index: 0, texto: t, workout_id: null }, libre))) };
  }

  const bn = sitio.data.bloqueN ?? 1;
  const sim = celdaTrasEscribir(leida.data, bloques.data, bn);
  sitio.data.indices.forEach((indice, k) => sim.poner(nivel, indice, pasos[k]!, ORIGEN_DE_LO_GUARDADO, SIN_ESCRIBIR - k));
  const out: NivelDeLaPropuesta[][] = [];
  for (const [k, indice] of sitio.data.indices.entries()) {
    const plan = planearEnSuBloque(sim.celda(), sim.bloques(), { nivel, bloque_n: bn, indice, texto: pasos[k]!, workout_id: SIN_ESCRIBIR - k });
    out.push(tabla(plan));
    // Lo que `generarParaDiezNiveles` escribe de este paso, antes del siguiente
    // (lo que ya es otro peldaño del nivel no se duplica).
    for (const n of plan) {
      if (n.accion !== "escribir" || !n.texto) continue;
      const delNivel = sim.celda().peldanos.filter((p) => p.nivel === n.nivel);
      if (buscarDuplicado(n.texto, null, delNivel, coord.discipline_code, coord.zone_code)) continue;
      sim.poner(n.nivel, indice, n.texto, ORIGEN_DE_LAS_DERIVADAS, SIN_ESCRIBIR - 100 * (k + 1) - n.nivel);
    }
  }
  return { ok: true, data: out };
}

/**
 * La celda como queda tras escribir en el bloque `bn`: `poner` deja un peldaño
 * en (nivel, `variation_index` del bloque), en lugar del que hubiera, y crea el
 * bloque del nivel si no existe (como `escribirPeldanoCore`).
 */
function celdaTrasEscribir(entera: CeldaDeBase, bloques: readonly BloqueDeLaCelda[] | null, bn: number) {
  let celda: CeldaDeBase = { ...entera, niveles: [...entera.niveles], peldanos: [...entera.peldanos] };
  const bs: BloqueDeLaCelda[] | null = bloques ? [...bloques] : null;
  let nuevoBloque = SIN_ESCRIBIR;
  const bloqueDe = (nivel: number): number => {
    const nv = celda.niveles.find((n) => n.nivel === nivel)!;
    if (bs) {
      const b = bs.find((x) => x.level_id === nv.level_id && x.bloque_n === bn);
      if (b) return b.id;
    } else if (nv.block_id != null) return nv.block_id;
    const id = nuevoBloque--;
    bs?.push({ id, level_id: nv.level_id, bloque_n: bn, zone_volume_meters: null, zone_volume_seconds: null, level_locked: false });
    // La cabecera del nivel es la de su primer bloque: solo cambia si no tenía ninguno.
    if (nv.block_id == null && (!bs || bn === 1)) {
      celda = { ...celda, niveles: celda.niveles.map((n) => (n.nivel === nivel ? { ...n, block_id: id } : n)) };
    }
    return id;
  };
  return {
    celda: () => celda,
    bloques: () => bs,
    poner(nivel: number, indice: number, texto: string, source: WorkoutSource, workoutId: number): void {
      const block_id = bloqueDe(nivel);
      const bloque_n = bs ? bn : 1;
      const fila: PeldanoDeBase = {
        workout_id: workoutId,
        block_id,
        nivel,
        variation_index: posicionEnElNivel(bloque_n, indice),
        texto,
        source,
        peldano_locked: false,
        bloque_n,
        indice_del_bloque: indice,
      };
      celda = {
        ...celda,
        peldanos: [...celda.peldanos.filter((p) => !(p.nivel === nivel && p.block_id === block_id && p.indice_del_bloque === indice)), fila],
      };
    },
  };
}
