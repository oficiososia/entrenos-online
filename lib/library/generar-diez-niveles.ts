/**
 * «GENERAR PARA LOS DIEZ» — un peldaño suyo, llevado a los diez niveles con su
 * notación (P8 de `docs/specs/rejilla-derivada/propuesta.md`, §6).
 *
 * Qué hace: lee la celda del peldaño, encadena hacia abajo y hacia arriba con
 * el motor de la rejilla (`planearDiezNiveles`: cada nivel apunta a su
 * volumen, con mesetas) y, en modo `escribir`, guarda cada derivada en SU
 * sitio (mismo `variation_index`) por la única puerta (`escribirPeldanoCore`),
 * con la notación SIEMPRE escrita. Sustituye para este camino el núcleo de
 * `propagateFamily` (`resolveWithRule`, que dejaba la notación en blanco y
 * abortaba sin `scaling_rule`): aquí no hace falta regla.
 *
 * ── CON QUÉ ORIGEN SE ESCRIBE: `machine_generated` ──────────────────────────
 * Las derivadas cambian SUS números: son de máquina. NO son
 * `machine_composed`, que en la base, en el linaje y en la etiqueta de la
 * pantalla significa «piezas suyas copiadas literales; el contenido es de él»
 * — falso para un `6x3’30` que él no escribió. (La primera versión las escribía
 * así; corregido el 15-oct tras la revisión.)
 *
 * ── LO QUE RESPETA (su respuesta del 15-oct, §8.4) ──────────────────────────
 * Lo suyo, los candados y lo de máquina de antes: aquí no se pisa (eso es
 * «rehacer», `rehacer-maquina.ts`, que lo archiva antes). Un peldaño suyo nuevo
 * en un nivel con diez: `escribirSemillaDelPlan` sustituye a uno de MÁQUINA en
 * su sitio, archivándolo (`sustituir-peldano.ts`), nunca a uno suyo; si los
 * diez son suyos devuelve «nivel lleno» con la lista para preguntarle.
 *
 * ── LA FAMILIA ───────────────────────────────────────────────────────────────
 * Si la celda ya tiene familia suya, los niveles que se escriben y no tenían
 * familia se ligan a ella (y «Deshacer» los desliga). NO se crea familia ni se
 * toca su `canonical_block_id`: la primera versión llamaba a
 * `resolveOrCreateFamily` con el bloque de la SEMILLA como canónico —un N5
 * escrito desde el plan pasaba a ser el canónico de la familia— y eso no se
 * deshacía.
 *
 * ── EL LINAJE: `parent_workout_id` = la semilla (25-oct) ────────────────────
 * Cada derivada guarda su semilla (`derivaDe`, catalog-cell-core.ts). Es lo que
 * deja a la progresión avanzar en N1–N9 por lo derivado de SU escalera de N10
 * —su decisión del 25-oct, «también por los derivados»: `cuentaParaProgresar`,
 * lib/periodization/siguiente-peldano.ts—. No se confunde con lo demás que usa
 * ese campo: las alternativas colgadas llevan `variation_index` nulo, y la
 * copia de una asignación (`isCoachEditedCopy`) tiene el padre en su MISMO
 * bloque; la semilla vive en otro nivel. Las derivadas escritas antes no lo
 * llevan: su relleno es `supabase/migrations/PROPUESTA_NO_APLICADA_relleno_semilla_derivadas.sql`.
 *
 * Si una escritura falla a medias, se deshace lo escrito y se dice.
 *
 * ── UN NIVEL ENTERO («Bajar N… a todos los niveles») ────────────────────────
 * `generarNivelParaDiezNiveles` hace lo mismo con CADA peldaño de un nivel, uno
 * detrás de otro, con una sola vista previa y un solo «Deshacer». Sustituye a
 * `propagateFamily` (retirado el 16-oct): aquel escribía la notación en
 * blanco, necesitaba una `scaling_rule` de familia y, con la definición única
 * de «suyo», pisaba los 22 `unknown` de natación·Z4. Esto no pisa nada
 * ocupado (suyo, de máquina o `unknown`): solo escribe los sitios vacíos.
 *
 * ── EL SEGUNDO BLOQUE (16-oct, `segundo-bloque.ts`) ──────────────────────────
 * Con la migración del segundo bloque, una celda puede tener dos bloques en un
 * nivel. La cadena ESCRIBE solo en el bloque de la semilla (`bloque_n`): mira
 * qué hay en su sitio en ese bloque (`celdaDelBloque`) y escribe en los bloques
 * con ese mismo número en los otros niveles; pero APRENDE de la celda entera
 * (`planearEnSuBloque`): lo suyo del bloque 1 sigue contando en el 2. Un bloque que no es el primero no se liga a la
 * familia (las lecturas por familia × nivel lo mezclarían con el primero).
 *
 * Quién lo llama: `app/(app)/library/generar-diez-niveles-actions.ts` (el
 * diálogo «Duplicar semana», tras «Escribir otro»; el panel «Escribir un
 * entreno» al guardar en N10; y «Bajar N… a todos los niveles» de la pantalla
 * de la celda, `components/library/bajar-el-nivel.tsx`); y
 * `escribirSemillaDelPlan`, solo `escribirEntreno`
 * (`app/(app)/library/escribir-entreno-actions.ts`), que trae su «Deshacer».
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import { deshacerPeldanoCore, escribirPeldanoCore, type PeldanoEscrito } from "@/lib/library/catalog-cell-core";
import { esDelEntrenador, type WorkoutSource } from "@/lib/library/version-lineage";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import { contextoDeCelda, type OpcionesDeDerivacion } from "@/lib/library/derivar-nivel";
import { leerCeldaDerivable, type CeldaDeBase, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import {
  planearDiezNiveles,
  type AccionDeNivel,
  type NivelPlaneado,
  type Ocupacion,
} from "@/lib/library/derivar/diez-niveles";
import {
  FALTA_MIGRACION_SEGUNDO_BLOQUE,
  bloqueNDe,
  bloquesDeLaCelda,
  celdaDelBloque,
  posicionEnElNivel,
  type BloqueDeLaCelda,
} from "@/lib/library/segundo-bloque";
import {
  peldanoEscritoSchema,
  peldanosEnUso,
  sustituirEnSuSitio,
  type Sustitucion,
} from "@/lib/library/sustituir-peldano";

type Db = SupabaseClient<Database>;

/** El origen de lo que escribe la cadena: máquina (ver la cabecera). */
export const ORIGEN_DE_LAS_DERIVADAS: WorkoutSource = "machine_generated";

/* ========================================================================== */
/* Tipos                                                                        */
/* ========================================================================== */

export interface OpcionesDiezNiveles {
  supabase: Db;
  userId: string;
  /** `vista_previa` no escribe nada; `escribir` guarda los niveles «escribir». */
  modo: "vista_previa" | "escribir";
  derivacion?: OpcionesDeDerivacion;
  /**
   * Lo que él ha marcado en la ventana tras guardar (su decisión 12 del
   * 20-dic: «se aceptan todos o algunos; desde cualquier nivel hacia abajo»).
   * Con esto solo se escriben esos niveles, y SOLO por debajo de la semilla;
   * `textos` es lo que él ha corregido a mano en un nivel: se guarda ese texto
   * y, como lo ha escrito él, como suyo (`coach_authored`). Sin `seleccion`,
   * como siempre: todos los niveles con sitio libre.
   */
  seleccion?: { niveles: readonly number[]; textos?: Readonly<Record<number, string>> };
}

export interface NivelGenerado extends NivelPlaneado {
  /** Solo en `escribir`: lo que se guardó. */
  escrito?: PeldanoEscrito;
  /** Solo en `escribir`: «escribir», pero ese texto ya era otro peldaño del nivel y no se duplicó. */
  duplicado?: { workout_id: number; variation_index: number };
}

/** Lo que viaja al cliente para «Deshacer» (y se valida al volver: `deshacerDiezNivelesSchema`). */
export interface DeshacerDiezNiveles {
  zona: string;
  escritos: PeldanoEscrito[];
  /** Bloques que esta escritura ligó a la familia (tenían `family_id` nulo). */
  familia_ligada: number[];
  family_id: string | null;
}

export interface DiezNiveles {
  coord: CoordenadaDeCelda;
  semilla: { workout_id: number; nivel: number; variation_index: number; texto: string };
  niveles: NivelGenerado[];
  /** Solo en `escribir`. */
  deshacer?: DeshacerDiezNiveles;
  /**
   * Solo en `escribir` con selección: los niveles que él MARCÓ y no se han
   * bajado, con su porqué. Antes se callaban (Mj, 21-dic).
   */
  no_bajados?: Array<{ nivel: number; motivo: string }>;
}

/** Por qué un nivel marcado no se baja, en su voz. */
const MOTIVO_NO_SE_BAJA: Record<AccionDeNivel, string> = {
  semilla: "es el nivel del que sale",
  escribir: "no hay derivada que escribir",
  sustituir: "hay uno de la IA en su sitio",
  suyo: "ya tiene un peldaño tuyo en ese sitio",
  bloqueado: "tiene candado",
  ocupado_maquina: "hay uno de la IA en su sitio y no se pisa",
  sin_derivada: "ninguna derivada cabe en ese nivel",
};


export type ResultadoDiezNiveles =
  | { ok: true; data: DiezNiveles }
  | { ok: false; error: string; /** Si falló a medias: ¿se pudo deshacer lo escrito? */ deshecho?: boolean };

/* ========================================================================== */
/* Leer la semilla (consultas planas: sin embebidos)                            */
/* ========================================================================== */

const FALLO = "No se ha podido leer el entreno. La consulta falló.";

type LecturaDeSemilla =
  | {
      ok: true;
      coord: CoordenadaDeCelda;
      semilla: { workout_id: number; nivel: number; variation_index: number; texto: string; block_id: number };
    }
  | { ok: false; error: string };

async function leerSemilla(supabase: Db, workoutId: number): Promise<LecturaDeSemilla> {
  const { data: w, error } = await supabase
    .from("workouts")
    .select("id, block_id, variation_index, description")
    .eq("id", workoutId)
    .maybeSingle();
  if (error) return { ok: false, error: FALLO };
  if (!w) return { ok: false, error: "No existe ese entreno." };
  const { data: b, error: eb } = await supabase
    .from("workout_blocks")
    .select("id, discipline_id, zone_id, objective_id, level_id")
    .eq("id", w.block_id)
    .maybeSingle();
  if (eb) return { ok: false, error: FALLO };
  if (!b) return { ok: false, error: "A ese entreno le falta la coordenada de su celda." };
  const [d, z, o, l] = await Promise.all([
    supabase.from("disciplines").select("code").eq("id", b.discipline_id).maybeSingle(),
    supabase.from("zones").select("code").eq("id", b.zone_id).maybeSingle(),
    supabase.from("objectives").select("code").eq("id", b.objective_id).maybeSingle(),
    supabase.from("athlete_levels").select("n").eq("id", b.level_id).maybeSingle(),
  ]);
  if (d.error || z.error || o.error || l.error) return { ok: false, error: FALLO };
  const disc = d.data?.code;
  const texto = (w.description ?? "").trim();
  if (!isDisciplineCode(disc) || !z.data?.code || !o.data?.code || typeof l.data?.n !== "number") {
    return { ok: false, error: "A ese entreno le falta la coordenada de su celda." };
  }
  if (w.variation_index == null) return { ok: false, error: "Ese entreno no es un peldaño de la escalera." };
  if (!texto) return { ok: false, error: "Ese peldaño no tiene notación: no hay nada que bajar." };
  return {
    ok: true,
    coord: { discipline_code: disc as DisciplineCode, zone_code: z.data.code, objective_code: o.data.code },
    semilla: { workout_id: w.id, nivel: l.data.n, variation_index: w.variation_index, texto, block_id: b.id },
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

/** La semilla de la cadena: su nivel, su bloque y su `variation_index` DENTRO de ese bloque. */
export interface SemillaEnSuBloque {
  nivel: number;
  bloque_n: number;
  indice: number;
  texto: string;
  workout_id: number | null;
}

/**
 * LA CADENA de una semilla. UNA función para escribir (`generarParaDiezNiveles`)
 * y para toda vista previa (la de un nivel entero y la de una propuesta,
 * `nivelesDeLaPropuesta` en `pedido/guardar.ts`): lo que él ve es lo que se
 * guarda.
 *  · El CONTEXTO (pesos por nivel, vocabulario, oráculo, techos del nivel) es
 *    la celda ENTERA, todos sus bloques. Antes era `celdaDelBloque`: una
 *    semilla del bloque 2 perdía lo suyo del 1 y la cadena caía al volumen de
 *    zona y, sin él, al 0,9. En la celda entera cada peldaño lleva su número en
 *    el nivel (#11… el bloque 2), y la semilla planea con el suyo.
 *  · La OCUPACIÓN (qué hay en su sitio en cada nivel, y el candado del nivel)
 *    es la de SU bloque: escribe en su `variation_index` de ese bloque.
 * `bloques` null = sin la migración del segundo bloque (un bloque por nivel).
 */
export function planearEnSuBloque(
  entera: CeldaDeBase,
  bloques: readonly BloqueDeLaCelda[] | null,
  semilla: SemillaEnSuBloque,
  derivacion?: OpcionesDeDerivacion,
): NivelPlaneado[] {
  const suBloque = bloques ? celdaDelBloque(entera, bloques, semilla.bloque_n) : entera;
  return planearDiezNiveles(
    contextoDeCelda(entera, derivacion),
    {
      nivel: semilla.nivel,
      variation_index: posicionEnElNivel(bloques ? semilla.bloque_n : 1, semilla.indice),
      texto: semilla.texto,
      workout_id: semilla.workout_id,
    },
    ocupacionDe(suBloque, semilla.indice),
  );
}

/* ========================================================================== */
/* generarParaDiezNiveles                                                       */
/* ========================================================================== */

/**
 * Lleva el peldaño `workoutId` a los diez niveles. En `vista_previa` solo
 * planea; en `escribir` guarda y devuelve lo necesario para deshacer
 * (`deshacerDiezNiveles`). Un fallo a medias deshace lo ya escrito.
 */
export async function generarParaDiezNiveles(
  workoutId: number,
  opciones: OpcionesDiezNiveles,
): Promise<ResultadoDiezNiveles> {
  const { supabase, userId, modo } = opciones;
  const s = await leerSemilla(supabase, workoutId);
  if (!s.ok) return s;
  const leida = await leerCeldaDerivable(supabase, s.coord);
  if (!leida.ok) return leida;
  // El bloque de la semilla: con la migración del segundo bloque, solo ése.
  const bloques = await bloquesDeLaCelda(supabase, leida.data.ids);
  if (!bloques.ok) return bloques;
  const bloqueN = bloques.data ? bloqueNDe(bloques.data, s.semilla.block_id) : undefined;
  const plan: NivelGenerado[] = planearEnSuBloque(
    leida.data,
    bloques.data,
    { nivel: s.semilla.nivel, bloque_n: bloqueN ?? 1, indice: s.semilla.variation_index, texto: s.semilla.texto, workout_id: s.semilla.workout_id },
    opciones.derivacion,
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

  const deshacer: DeshacerDiezNiveles = { zona: s.coord.zone_code, escritos: [], familia_ligada: [], family_id: null };
  const fallar = async (error: string): Promise<ResultadoDiezNiveles> => {
    const r = await deshacerDiezNiveles(supabase, deshacer);
    return { ok: false, error: r.ok ? `${error} No ha quedado nada escrito.` : `${error} Y al deshacer: ${r.error}`, deshecho: r.ok };
  };

  const sel = opciones.seleccion;
  const noBajados: Array<{ nivel: number; motivo: string }> = [];
  for (const n of plan) {
    const marcado = Boolean(sel?.niveles.includes(n.nivel));
    if (n.accion !== "escribir" || !n.texto) {
      // Un nivel que él marcó y no se baja se DICE (Mj): no se calla.
      if (marcado) noBajados.push({ nivel: n.nivel, motivo: MOTIVO_NO_SE_BAJA[n.accion] });
      continue;
    }
    if (sel && !marcado) continue;
    if (sel && n.nivel >= s.semilla.nivel) {
      noBajados.push({ nivel: n.nivel, motivo: "no está por debajo del suyo" });
      continue;
    }
    const corregido = sel?.textos?.[n.nivel]?.trim();
    const texto = corregido || n.texto;
    const r = await escribirPeldanoCore(
      supabase,
      userId,
      { ...s.coord, level_n: n.nivel },
      s.semilla.variation_index,
      texto,
      corregido && corregido !== n.texto ? "coach_authored" : ORIGEN_DE_LAS_DERIVADAS,
      // La semilla viaja como linaje (`cuentaParaProgresar`).
      { derivaDe: s.semilla.workout_id, ...(bloqueN != null ? { bloqueN } : {}) },
    );
    // Ese texto ya es otro peldaño de ese nivel: no se duplica (la puerta se
    // niega) y la cadena sigue con los demás niveles.
    if (!r.ok && r.duplicado) {
      n.duplicado = r.duplicado;
      if (marcado) noBajados.push({ nivel: n.nivel, motivo: `ya es el #${r.duplicado.variation_index} de ese nivel` });
      continue;
    }
    if (!r.ok) return fallar(`N${n.nivel}: ${r.error}`);
    n.escrito = r.data;
    deshacer.escritos.push(r.data);
  }

  // La familia: solo si ya existe, y solo los niveles que no tenían. Un
  // segundo bloque no se liga (ver la cabecera).
  const escritosEn = [...new Set(deshacer.escritos.map((e) => e.block_id))];
  if (escritosEn.length > 0 && (bloqueN ?? 1) === 1) {
    const { data: familia, error: ef } = await supabase
      .from("workout_families")
      .select("id")
      .eq("discipline_id", leida.data.ids.discipline_id)
      .eq("zone_id", leida.data.ids.zone_id)
      .eq("objective_id", leida.data.ids.objective_id)
      .eq("owner_user_id", userId)
      .maybeSingle();
    if (ef) return fallar("No se ha podido leer la familia de la celda.");
    if (familia) {
      deshacer.family_id = familia.id;
      const { data: sinFamilia, error: es } = await supabase
        .from("workout_blocks")
        .select("id")
        .in("id", escritosEn)
        .is("family_id", null);
      if (es) return fallar("No se ha podido leer la familia de los niveles.");
      const ids = (sinFamilia ?? []).map((b) => b.id);
      if (ids.length > 0) {
        const { error: eu } = await supabase.from("workout_blocks").update({ family_id: familia.id }).in("id", ids);
        if (eu) return fallar("No se han podido ligar los niveles a la familia.");
        deshacer.familia_ligada = ids;
      }
    }
  }

  return { ok: true, data: { ...base, deshacer, ...(noBajados.length > 0 ? { no_bajados: noBajados } : {}) } };
}

/** Deshace lo que escribió `generarParaDiezNiveles`: desliga la familia y devuelve cada peldaño, en orden inverso. */
export async function deshacerDiezNiveles(
  supabase: Db,
  d: DeshacerDiezNiveles,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (d.familia_ligada.length > 0 && d.family_id) {
    const { error } = await supabase
      .from("workout_blocks")
      .update({ family_id: null })
      .in("id", d.familia_ligada)
      .eq("family_id", d.family_id);
    if (error) return { ok: false, error: "No se han podido desligar los niveles de la familia." };
  }
  for (const e of [...d.escritos].reverse()) {
    const r = await deshacerPeldanoCore(supabase, e, d.zona);
    if (!r.ok) return { ok: false, error: r.error };
  }
  return { ok: true };
}

/** El «Deshacer» de los diez niveles tal como vuelve del cliente: se valida antes de tocar nada. */
export const deshacerDiezNivelesSchema = z.object({
  zona: z.string().regex(/^Z[1-8]$/),
  escritos: z.array(peldanoEscritoSchema).max(10),
  familia_ligada: z.array(z.number().int().positive()).max(10),
  family_id: z.string().uuid().nullable(),
});

/* ========================================================================== */
/* Un nivel entero: cada peldaño, a los diez                                    */
/* ========================================================================== */

export interface PeldanoEnDiez {
  workout_id: number;
  variation_index: number;
  texto: string;
  niveles: NivelGenerado[];
}

export interface NivelEnDiez {
  coord: CoordenadaDeCelda;
  nivel: number;
  peldanos: PeldanoEnDiez[];
  /** Solo en `escribir`: un «Deshacer» por peldaño, en el orden en que se escribieron. */
  deshacer?: DeshacerNivelEnDiez;
}

export interface DeshacerNivelEnDiez {
  pasos: DeshacerDiezNiveles[];
}

export type ResultadoNivelEnDiez =
  | { ok: true; data: NivelEnDiez }
  | { ok: false; error: string; deshecho?: boolean };

/**
 * «Bajar N… a todos los niveles»: cada peldaño con notación del nivel, llevado a
 * los diez con la cadena de la rejilla derivada. La vista previa planea todos
 * con UNA lectura de la celda; escribir los hace de uno en uno con
 * `generarParaDiezNiveles` (que vuelve a leer: se escribe lo de ahora) y, si
 * uno falla, deshace los ya escritos.
 */
export async function generarNivelParaDiezNiveles(
  coord: CoordenadaDeCelda,
  nivel: number,
  opciones: OpcionesDiezNiveles,
): Promise<ResultadoNivelEnDiez> {
  const { supabase, modo } = opciones;
  const celda = await leerCeldaDerivable(supabase, coord);
  if (!celda.ok) return celda;
  const semillas = celda.data.peldanos
    .filter((p) => p.nivel === nivel && p.texto.trim().length > 0)
    .sort((a, b) => a.variation_index - b.variation_index);

  if (modo === "vista_previa") {
    // Cada semilla se planea en la celda de SU bloque, como la escribirá
    // `generarParaDiezNiveles` (segundo-bloque.ts). Con un bloque por nivel
    // (sin la migración, o sin ningún segundo bloque) es la celda, sin leer más.
    const hayVarios = celda.data.peldanos.some((p) => p.bloque_n > 1);
    const bloques = hayVarios ? await bloquesDeLaCelda(supabase, celda.data.ids) : ({ ok: true, data: null } as const);
    if (!bloques.ok) return bloques;
    return {
      ok: true,
      data: {
        coord,
        nivel,
        peldanos: semillas.map((p) => ({
          workout_id: p.workout_id,
          variation_index: p.variation_index,
          texto: p.texto,
          niveles: planearEnSuBloque(
            celda.data,
            bloques.data,
            {
              nivel,
              bloque_n: bloques.data ? p.bloque_n : 1,
              indice: bloques.data ? p.indice_del_bloque : p.variation_index,
              texto: p.texto,
              workout_id: p.workout_id,
            },
            opciones.derivacion,
          ),
        })),
      },
    };
  }

  const deshacer: DeshacerNivelEnDiez = { pasos: [] };
  const peldanos: PeldanoEnDiez[] = [];
  for (const p of semillas) {
    const r = await generarParaDiezNiveles(p.workout_id, opciones);
    if (!r.ok) {
      const d = await deshacerNivelEnDiez(opciones.supabase, deshacer);
      return {
        ok: false,
        error: d.ok ? `#${p.variation_index}: ${r.error} No ha quedado nada escrito.` : `#${p.variation_index}: ${r.error} Y al deshacer: ${d.error}`,
        deshecho: d.ok,
      };
    }
    peldanos.push({ workout_id: p.workout_id, variation_index: p.variation_index, texto: p.texto, niveles: r.data.niveles });
    if (r.data.deshacer) deshacer.pasos.push(r.data.deshacer);
  }
  return { ok: true, data: { coord, nivel, peldanos, deshacer } };
}

/** Deshace `generarNivelParaDiezNiveles`: cada peldaño, en orden inverso. */
export async function deshacerNivelEnDiez(
  supabase: Db,
  d: DeshacerNivelEnDiez,
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const paso of [...d.pasos].reverse()) {
    const r = await deshacerDiezNiveles(supabase, paso);
    if (!r.ok) return r;
  }
  return { ok: true };
}

export const deshacerNivelEnDiezSchema = z.object({
  pasos: z.array(deshacerDiezNivelesSchema).max(10),
});

/* ========================================================================== */
/* La semilla que llega del plan                                                */
/* ========================================================================== */

export interface NivelLleno {
  nivel: number;
  /** Los de máquina del nivel; `en_uso` = alguna sesión puesta (o un hueco de grupo) lo referencia y no se sustituye. */
  candidatos_maquina: Array<{ workout_id: number; variation_index: number; texto: string; source: string | null; en_uso: boolean }>;
  /** Los suyos; también con `en_uso`, para que la pantalla no ofrezca pisar uno que está puesto. */
  suyos: Array<{ workout_id: number; variation_index: number; texto: string; en_uso: boolean }>;
  motivo: string;
}

export type ResultadoSemilla =
  | { ok: true; data: PeldanoEscrito; /** Si ha sustituido a uno de máquina: para deshacer y para decirlo. */ sustitucion?: Sustitucion }
  | { ok: false; error: string; nivel_lleno?: NivelLleno };

const LLENO_DE_LOS_SUYOS =
  "Este nivel ya tiene sus diez peldaños y son todos tuyos: elige cuál sustituir.";
const LLENO_EN_USO =
  "Este nivel ya tiene diez peldaños y los de máquina están en uso en sesiones puestas: elige cuál sustituir.";

/**
 * (1)-(2) del §6: el peldaño que él escribe en el plan se lee con
 * `leerEntreno` y se guarda en su nivel por la única puerta (`destino:
 * "nuevo"`). Con el nivel LLENO (su regla del 15-oct: «creados por el
 * entrenador solo hay 10, el resto son variaciones hechas con IA») sustituye a
 * uno de MÁQUINA en su sitio, archivándolo: el que diga `sustituir`, o el de
 * máquina más alto en su orden que no esté en uso. Nunca a uno suyo: si no
 * queda ninguno de máquina libre, «nivel lleno» con las dos listas para que la
 * pantalla le pregunte.
 * Después, `generarParaDiezNiveles(workout_id, …)`.
 */
export async function escribirSemillaDelPlan(
  supabase: Db,
  userId: string,
  coord: CoordenadaDeCelda,
  nivel: number,
  texto: string,
  source: WorkoutSource = "coach_authored",
  sustituir?: number,
  /** El bloque del nivel (segundo bloque); sin él, el primero. */
  bloqueN?: number,
): Promise<ResultadoSemilla> {
  const lectura = leerEntreno(texto, coord.discipline_code);
  if (lectura.estado === "vacio") return { ok: false, error: "Escribe el entreno antes de guardarlo." };
  if (lectura.estado === "varios") return { ok: false, error: `Hay ${lectura.cuantos} entrenos en el texto: escribe uno.` };

  const leida = await leerCeldaDerivable(supabase, coord);
  if (!leida.ok) return leida;
  const bloques = await bloquesDeLaCelda(supabase, leida.data.ids);
  if (!bloques.ok) return bloques;
  if (bloqueN != null && bloqueN > 1 && bloques.data == null) return { ok: false, error: FALTA_MIGRACION_SEGUNDO_BLOQUE };
  // Con la migración, los diez de UN bloque (el pedido, o el primero).
  const n = bloques.data ? (bloqueN ?? 1) : undefined;
  const celda = { data: bloques.data ? celdaDelBloque(leida.data, bloques.data, n!) : leida.data };
  const delNivel = celda.data.peldanos.filter((p) => p.nivel === nivel);
  if (delNivel.length < TOPE_ESPINA) {
    return escribirPeldanoCore(
      supabase,
      userId,
      { ...coord, level_n: nivel },
      "nuevo",
      lectura.principal,
      source,
      n != null ? { bloqueN: n } : undefined,
    );
  }
  // Un bloque que no es el primero no sustituye: la sustitución escribe por
  // la coordenada (el primer bloque). Lleno = se abre el siguiente.
  if (n != null && n > 1) return { ok: false, error: `El bloque ${n} de N${nivel} ya tiene sus diez.` };

  const maquina = delNivel.filter((p) => !esDelEntrenador(p.source));
  const uso = await peldanosEnUso(supabase, delNivel.map((p) => p.workout_id));
  if (!uso.ok) return uso;
  const libres = maquina.filter((p) => !uso.data.has(p.workout_id) && !p.peldano_locked);
  const elegido =
    sustituir != null
      ? (libres.find((p) => p.workout_id === sustituir) ?? null)
      : ([...libres].sort((a, b) => b.variation_index - a.variation_index)[0] ?? null);
  if (!elegido) {
    const motivo = maquina.length === 0 ? LLENO_DE_LOS_SUYOS : LLENO_EN_USO;
    return {
      ok: false,
      error: sustituir != null ? "Ese peldaño no se puede sustituir: es tuyo, está en uso o tiene candado." : motivo,
      nivel_lleno: {
        nivel,
        candidatos_maquina: maquina.map((p) => ({
          workout_id: p.workout_id,
          variation_index: p.variation_index,
          texto: p.texto,
          source: p.source,
          en_uso: uso.data.has(p.workout_id),
        })),
        suyos: delNivel
          .filter((p) => esDelEntrenador(p.source))
          .map((p) => ({
            workout_id: p.workout_id,
            variation_index: p.variation_index,
            texto: p.texto,
            en_uso: uso.data.has(p.workout_id),
          })),
        motivo,
      },
    };
  }
  const r = await sustituirEnSuSitio(
    supabase,
    userId,
    coord,
    { workout_id: elegido.workout_id, nivel, variation_index: elegido.variation_index, bloque_n: n ?? 1 },
    lectura.principal,
    source,
  );
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, data: r.data.escrito, sustitucion: r.data };
}
