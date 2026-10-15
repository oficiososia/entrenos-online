/**
 * «GENERAR PARA LOS DIEZ» — un peldaño suyo, llevado a los diez niveles con su
 * notación (P8 de `docs/specs/rejilla-derivada/propuesta.md`, §6).
 *
 * Qué hace: lee la celda del peldaño, encadena la −vol hacia abajo y la +vol
 * hacia arriba con el motor de la rejilla (`planearDiezNiveles`) y, en modo
 * `escribir`, guarda cada derivada en SU sitio (mismo `variation_index`) por la
 * única puerta (`escribirPeldanoCore`), con `source: "machine_composed"` y la
 * notación SIEMPRE escrita. Sustituye para este camino el núcleo de
 * `propagateFamily` (`resolveWithRule`, que dejaba la notación en blanco y
 * abortaba sin `scaling_rule`): aquí no hace falta regla.
 *
 * Lo que respeta (su respuesta del 15-oct, §8.4): lo suyo, los candados, y lo
 * de máquina de antes —que no se pisa porque él pidió ARCHIVARLO al
 * sustituirlo y `workouts` no tiene archivo—. Un peldaño suyo nuevo en un nivel
 * con diez no entra: `escribirSemillaDelPlan` devuelve «nivel lleno» con los
 * candidatos de máquina y los suyos, y no sustituye nada.
 *
 * NO toca `parent_workout_id`: medido con `git grep` el 15-oct, la ficha de la
 * asignación (`assignment-detail-sheet.tsx`) pinta «Tu copia propia — deriva del
 * entreno #N» para cualquier fila con ese campo, y las alternativas colgadas lo
 * usan con `variation_index` nulo. Una derivada de otro nivel no es ninguna de
 * las dos cosas. El origen viaja en el resultado (`de_workout_id`), no en la base.
 *
 * Quién lo llama: `app/(app)/library/generar-diez-niveles-actions.ts` (y el
 * selector de planificación, «Duplicar y progresar», desde su server action).
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import { resolveOrCreateFamily } from "@/lib/library/resolve-or-create-family";
import {
  deshacerPeldanoCore,
  escribirPeldanoCore,
  type PeldanoEscrito,
} from "@/lib/library/catalog-cell-core";
import type { WorkoutSource } from "@/lib/library/version-lineage";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import { contextoDeCelda, type OpcionesDeDerivacion } from "@/lib/library/derivar-nivel";
import { esSuyo } from "@/lib/library/derivar/celda";
import { leerCeldaDerivable, type CeldaDeBase, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import { planearDiezNiveles, type NivelPlaneado, type Ocupacion } from "@/lib/library/derivar/diez-niveles";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* Tipos                                                                        */
/* ========================================================================== */

export interface OpcionesDiezNiveles {
  supabase: Db;
  userId: string;
  /** `vista_previa` no escribe nada; `escribir` guarda los niveles «escribir»/«regenerar». */
  modo: "vista_previa" | "escribir";
  derivacion?: OpcionesDeDerivacion;
}

export interface NivelGenerado extends NivelPlaneado {
  /** Solo en `escribir`: lo que se guardó, para «Deshacer». */
  escrito?: PeldanoEscrito;
}

export interface DiezNiveles {
  coord: CoordenadaDeCelda;
  semilla: { workout_id: number; nivel: number; variation_index: number; texto: string };
  niveles: NivelGenerado[];
  /** Solo en `escribir`. */
  family_id?: string;
}

export type ResultadoDiezNiveles =
  | { ok: true; data: DiezNiveles }
  | { ok: false; error: string; escritos?: PeldanoEscrito[] };

/* ========================================================================== */
/* Leer la semilla                                                              */
/* ========================================================================== */

function una<T>(e: T | T[] | null | undefined): T | null {
  if (e == null) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

async function leerSemilla(supabase: Db, workoutId: number) {
  const { data, error } = await supabase
    .from("workouts")
    .select(
      "id, variation_index, description, workout_blocks!inner(id, disciplines(code), zones(code), objectives(code), athlete_levels(n))",
    )
    .eq("id", workoutId)
    .maybeSingle();
  if (error) return { ok: false as const, error: "No se ha podido leer el entreno. La consulta falló." };
  if (!data) return { ok: false as const, error: "No existe ese entreno." };
  const fila = data as unknown as {
    id: number;
    variation_index: number | null;
    description: string | null;
    workout_blocks: unknown;
  };
  const bloque = una(fila.workout_blocks) as {
    id: number;
    disciplines: unknown;
    zones: unknown;
    objectives: unknown;
    athlete_levels: unknown;
  } | null;
  const disc = (una(bloque?.disciplines) as { code?: string } | null)?.code;
  const zona = (una(bloque?.zones) as { code?: string } | null)?.code;
  const obj = (una(bloque?.objectives) as { code?: string } | null)?.code;
  const nivel = (una(bloque?.athlete_levels) as { n?: number } | null)?.n;
  const texto = (fila.description ?? "").trim();
  if (!bloque || !isDisciplineCode(disc) || !zona || !obj || typeof nivel !== "number") {
    return { ok: false as const, error: "A ese entreno le falta la coordenada de su celda." };
  }
  if (fila.variation_index == null) return { ok: false as const, error: "Ese entreno no es un peldaño de la escalera." };
  if (!texto) return { ok: false as const, error: "Ese peldaño no tiene notación: no hay nada que bajar." };
  return {
    ok: true as const,
    coord: { discipline_code: disc as DisciplineCode, zone_code: zona, objective_code: obj },
    semilla: { workout_id: fila.id, nivel, variation_index: fila.variation_index, texto, block_id: bloque.id },
  };
}

/** Qué hay en el sitio de la semilla en cada nivel. */
function ocupacionDe(celda: CeldaDeBase, vi: number): Ocupacion {
  return (nivel) => {
    const p = celda.peldanos.find((x) => x.nivel === nivel && x.variation_index === vi) ?? null;
    const n = celda.niveles.find((x) => x.nivel === nivel);
    return {
      ocupante: p ? { workout_id: p.workout_id, texto: p.texto, source: p.source, peldano_locked: p.peldano_locked } : null,
      nivelBloqueado: n?.level_locked ?? false,
    };
  };
}

/* ========================================================================== */
/* generarParaDiezNiveles                                                       */
/* ========================================================================== */

/**
 * Lleva el peldaño `workoutId` a los diez niveles. En `vista_previa` solo
 * planea; en `escribir` guarda y devuelve lo escrito (para deshacer con
 * `deshacerDiezNiveles`). Si una escritura falla a medias, devuelve el error
 * con lo que ya se escribió, para que quien llama pueda deshacerlo.
 */
export async function generarParaDiezNiveles(
  workoutId: number,
  opciones: OpcionesDiezNiveles,
): Promise<ResultadoDiezNiveles> {
  const { supabase, userId, modo } = opciones;
  const s = await leerSemilla(supabase, workoutId);
  if (!s.ok) return s;
  const celda = await leerCeldaDerivable(supabase, s.coord);
  if (!celda.ok) return celda;

  const ctx = contextoDeCelda(celda.data, opciones.derivacion);
  const plan: NivelGenerado[] = planearDiezNiveles(
    ctx,
    { nivel: s.semilla.nivel, variation_index: s.semilla.variation_index, texto: s.semilla.texto, workout_id: s.semilla.workout_id },
    ocupacionDe(celda.data, s.semilla.variation_index),
  );
  const base: DiezNiveles = {
    coord: s.coord,
    semilla: {
      workout_id: s.semilla.workout_id,
      nivel: s.semilla.nivel,
      variation_index: s.semilla.variation_index,
      texto: s.semilla.texto,
    },
    niveles: plan,
  };
  if (modo === "vista_previa") return { ok: true, data: base };

  const familia = await resolveOrCreateFamily(supabase, {
    disciplineId: celda.data.ids.discipline_id,
    zoneId: celda.data.ids.zone_id,
    objectiveId: celda.data.ids.objective_id,
    ownerUserId: userId,
    canonicalBlockId: s.semilla.block_id,
  });
  if (!familia.ok) return { ok: false, error: familia.error };

  const escritos: PeldanoEscrito[] = [];
  for (const n of plan) {
    if ((n.accion !== "escribir" && n.accion !== "regenerar") || !n.texto) continue;
    const r = await escribirPeldanoCore(
      supabase,
      userId,
      { ...s.coord, level_n: n.nivel },
      s.semilla.variation_index,
      n.texto,
      "machine_composed",
      // Rehacer una derivada nuestra puede encoger su estructura: es nuestra.
      { confirmarPerdida: n.accion === "regenerar" },
    );
    if (!r.ok) return { ok: false, error: `N${n.nivel}: ${r.error}`, escritos };
    n.escrito = r.data;
    escritos.push(r.data);
  }

  // Los niveles nuevos, a la familia (los que ya la tenían no se tocan).
  const bloques = [...new Set(escritos.map((e) => e.block_id))];
  if (bloques.length > 0) {
    const { error } = await supabase
      .from("workout_blocks")
      .update({ family_id: familia.familyId })
      .in("id", bloques)
      .is("family_id", null);
    if (error) return { ok: false, error: "Se ha escrito, pero no se han podido ligar los niveles a la familia.", escritos };
  }

  return { ok: true, data: { ...base, family_id: familia.familyId } };
}

/** Deshace lo que escribió `generarParaDiezNiveles`, en orden inverso. */
export async function deshacerDiezNiveles(
  supabase: Db,
  escritos: readonly PeldanoEscrito[],
  zonaDeLaCelda: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const e of [...escritos].reverse()) {
    const r = await deshacerPeldanoCore(supabase, e, zonaDeLaCelda);
    if (!r.ok) return { ok: false, error: r.error };
  }
  return { ok: true };
}

/* ========================================================================== */
/* La semilla que llega del plan                                                */
/* ========================================================================== */

export interface NivelLleno {
  nivel: number;
  /** Los que su respuesta deja sustituir (máquina, `unknown`, compuestos). */
  candidatos_maquina: Array<{ workout_id: number; variation_index: number; texto: string; source: string | null }>;
  suyos: Array<{ workout_id: number; variation_index: number; texto: string }>;
  /** Por qué no se sustituye solo: no hay archivo de entrenos. */
  motivo: string;
}

export type ResultadoSemilla =
  | { ok: true; data: PeldanoEscrito }
  | { ok: false; error: string; nivel_lleno?: NivelLleno };

const SIN_ARCHIVO =
  "Este nivel ya tiene sus diez peldaños. Tu respuesta del 15-oct es que uno tuyo nuevo sustituya a uno de " +
  "máquina y que el de máquina se archive, no se borre; la tabla de entrenos no tiene archivo todavía, así " +
  "que no se ha sustituido ninguno.";

/**
 * (1)-(2) del §6: el peldaño que él escribe en el plan se lee con
 * `leerEntreno` y se guarda en su nivel por la única puerta (`destino:
 * "nuevo"`). Un nivel con diez → «nivel lleno» tipado (§8.4), sin escribir.
 * Después, `generarParaDiezNiveles(workout_id, …)`.
 */
export async function escribirSemillaDelPlan(
  supabase: Db,
  userId: string,
  coord: CoordenadaDeCelda,
  nivel: number,
  texto: string,
  source: WorkoutSource = "coach_authored",
): Promise<ResultadoSemilla> {
  const lectura = leerEntreno(texto, coord.discipline_code);
  if (lectura.estado === "vacio") return { ok: false, error: "Escribe el entreno antes de guardarlo." };
  if (lectura.estado === "varios") return { ok: false, error: `Hay ${lectura.cuantos} entrenos en el texto: escribe uno.` };

  const celda = await leerCeldaDerivable(supabase, coord);
  if (!celda.ok) return celda;
  const delNivel = celda.data.peldanos.filter((p) => p.nivel === nivel);
  if (delNivel.length >= TOPE_ESPINA) {
    return {
      ok: false,
      error: SIN_ARCHIVO,
      nivel_lleno: {
        nivel,
        candidatos_maquina: delNivel
          .filter((p) => !esSuyo(p))
          .map((p) => ({ workout_id: p.workout_id, variation_index: p.variation_index, texto: p.texto, source: p.source })),
        suyos: delNivel
          .filter((p) => esSuyo(p))
          .map((p) => ({ workout_id: p.workout_id, variation_index: p.variation_index, texto: p.texto })),
        motivo: SIN_ARCHIVO,
      },
    };
  }
  return escribirPeldanoCore(supabase, userId, { ...coord, level_n: nivel }, "nuevo", lectura.principal, source);
}
