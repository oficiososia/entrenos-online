"use server";

/**
 * ESCRIBIR UN ENTRENO EN LA BIBLIOTECA — la única puerta, en acciones finas.
 *
 * Las llama la ventana «Meter un entreno» (`components/library/
 * ventana-entreno/ventana-de-entreno.tsx`), que se abre al tocar una casilla de la rejilla
 * [su «celda»], desde el botón «Escribir un entreno» de la pantalla del bloque,
 * desde «+ Nuevo › Bloque» y desde la tarjeta del copiloto cuando le piden
 * «créame esto». Tres acciones:
 *
 *   `escribirEntreno`          — guarda la parte principal en LA casilla elegida
 *                                (`escribirPeldanoCore`: el peldaño exacto) o como
 *                                uno NUEVO del nivel con la regla del tope de diez
 *                                (`escribirSemillaDelPlan`: en un nivel lleno
 *                                sustituye al de máquina más alto libre, archivado;
 *                                si los diez son suyos vuelve «nivel lleno» con la
 *                                lista para que él elija) y, si él lo deja marcado, el
 *                                calentamiento y la vuelta a la calma como
 *                                PIEZAS del nivel (`saveWarmupsToLibrary`), y
 *                                los suaves ENTRE bloques de la principal como
 *                                piezas del PELDAÑO (`peldano_suaves`, M16). NO
 *                                baja a otros niveles: eso es un botón suyo.
 *   `deshacerEscribirEntreno`  — el «Deshacer» del aviso: lo deja todo como
 *                                estaba, con la foto que devolvió la escritura.
 *                                Con el id de su fila en «Últimos cambios»
 *                                (`cambio_id`, el toast y la lista) se reclama
 *                                antes: dos clics no deshacen dos veces. Lo
 *                                nuevo que ya está en el plan de un atleta no
 *                                se borra (`peldanoNuevoEnUso`), lo que tiene
 *                                otro guardado encima tampoco (`guardadoEncima`,
 *                                M15), y una pieza que ya usan otros niveles,
 *                                peldaños o sesiones solo se descuelga
 *                                (`usosDeLaPieza`).
 *   `leerConIA`                — el botón «Que lo lea la IA», solo a petición y
 *                                solo cuando el lector dejó algo en ámbar. La IA
 *                                TRADUCE a su notación; la estructura la vuelve a
 *                                construir el lector determinista en el panel.
 *
 * ── EL DESHACER: EL TOKEN Y SU FILA EN «ÚLTIMOS CAMBIOS» ───────────────────
 * Guardar devuelve un token con lo necesario para volver atrás (la foto del
 * peldaño, la cabecera, las piezas creadas y los huecos de antes) y lo apunta
 * en la tabla `ultimos_cambios` (`apuntarCambio`), desde donde se puede
 * deshacer días después; el toast lleva el mismo token y el id de esa fila.
 * Lo que vuelve se valida aquí y se escribe con la sesión del entrenador
 * (RLS): solo puede devolver a su estado anterior filas que ya podía escribir.
 *
 * El ORDEN de deshacer (Mj, 21-dic): primero el peldaño —lo que se ve en la
 * casilla—, y solo después las piezas. Si algo de las piezas falla a mitad, la
 * casilla ya está como estaba y lo que queda suelto se dice (`aviso`); antes
 * era al revés y un fallo podía dejar el peldaño nuevo sin sus piezas.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { modelFor } from "@/lib/ai/model-config";
import { splitDictatedWorkout } from "@/lib/ai/voice-workout-split";
import {
  SCAFFOLD_LEVELS,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_ZONE_CODES,
} from "@/lib/library/catalog-scaffold";
import {
  deshacerPeldanoCore,
  escribirPeldanoCore,
  peldanoNuevoEnUso,
  type PeldanoEscrito,
} from "@/lib/library/catalog-cell-core";
import { usosDeLaPieza } from "@/lib/library/peldanos-en-uso";
import {
  colgarSuaves,
  leerEnlacesDeSuaves,
  suavesDeLaPrincipal,
  type EnlaceDeSuave,
} from "@/lib/library/piezas/suaves-del-peldano";
import { escribirSemillaDelPlan, type NivelLleno } from "@/lib/library/generar-diez-niveles";
import { deshacerSustituciones, sustitucionSchema, type Sustitucion } from "@/lib/library/sustituir-peldano";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { apuntarCambio, deshacerUnaVez } from "@/lib/ultimos-cambios/queries";
import { TIPO_ESCRIBIR_ENTRENO, TIPO_ESCRIBIR_VARIOS, dondeEnLaBiblioteca } from "@/lib/library/ultimos-cambios";
import { BLOQUES_MAXIMOS, PELDANOS_POR_BLOQUE, sitioEnElNivel } from "@/lib/library/segundo-bloque";
import { fueraDeSuNivel } from "@/lib/library/rejilla-derivada";
import type { WorkoutSource } from "@/lib/library/version-lineage";
import { saveWarmupsToLibrary } from "@/app/(app)/library/warmup-save-actions";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      /** El guardado se ha parado porque reduciría lo guardado. Ver `guardarAunquePierda`. */
      perdida?: { resumen: string; metros: number; series: number; pasos: number };
      /** El nivel ya tiene sus diez y no hay uno de máquina libre: él elige cuál sustituir. */
      nivel_lleno?: NivelLleno;
    };

const DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const ZONE_CODES = SCAFFOLD_ZONE_CODES as readonly string[];
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]];
/** El nivel de referencia: el único desde el que se OFRECE bajar a los demás. */

const coordSchema = z.object({
  discipline_code: z.enum(DISCIPLINE_CODES),
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
  level_n: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), { message: "Nivel fuera de rango" }),
});

/**
 * De dónde viene el texto → su procedencia en `workouts.source`. La lee la
 * rejilla para no firmarle lo que no escribió:
 *   · escrito → `coach_authored` (lo tecleó aquí)
 *   · dictado → `coach_dictated` (lo dijo él; lo transcribió la máquina)
 *   · pegado  → `coach_imported` (su texto, traído de TrainingPeaks u otro sitio)
 *   · ia      → `coach_dictated` (SU texto, que la IA solo pasó a su notación
 *               con «Que lo lea la IA»: lo transcribió la máquina, como el
 *               dictado; la sesión es la que él escribió)
 *   · propuesta → `coach_approved`: una derivada de la REJILLA que guarda tal
 *               cual. Es el ÚNICO camino que escribe `coach_approved`, y por
 *               su decisión del 15-oct cuenta como SUYO (`esDelEntrenador`).
 *               Si la toca antes, llega como `escrito`.
 *   · maquina → `machine_generated`: un peldaño de máquina que guarda tal cual
 *               (sigue siendo de máquina).
 *   · copiloto → `machine_generated`: lo que propone el copiloto y él acepta
 *               sin tocar. Su regla: «los creados por el entrenador son los 10;
 *               el resto son variaciones hechas con IA».
 */
const ORIGEN_A_SOURCE: Record<
  "escrito" | "dictado" | "pegado" | "ia" | "propuesta" | "maquina" | "copiloto",
  WorkoutSource
> = {
  escrito: "coach_authored",
  dictado: "coach_dictated",
  pegado: "coach_imported",
  ia: "coach_dictated",
  propuesta: "coach_approved",
  maquina: "machine_generated",
  copiloto: "machine_generated",
};

const escribirSchema = coordSchema.extend({
  /**
   * Un peldaño EXACTO (la casilla tocada, por su número en el NIVEL: #11… es
   * el segundo bloque, `lib/library/segundo-bloque.ts`) o uno nuevo al final
   * de la espina.
   */
  destino: z.union([z.number().int().min(1).max(BLOQUES_MAXIMOS * PELDANOS_POR_BLOQUE), z.literal("nuevo")]),
  texto: z.string().trim().min(1, "Escribe el entreno antes de guardarlo.").max(4000),
  origen: z.enum(["escrito", "dictado", "pegado", "ia", "propuesta", "maquina", "copiloto"]),
  /** Las partes que él ha dejado marcadas para guardarse como piezas. */
  piezas: z
    .object({
      calentamiento: z.array(z.string().trim().min(1).max(2000)).max(20).optional(),
      vuelta: z.array(z.string().trim().min(1).max(2000)).max(20).optional(),
      /**
       * Los suaves ENTRE bloques de la principal (`queSeGuarda`, M16). Sin
       * ellos (otras puertas), se sacan del texto con la misma regla.
       */
      suaves: z
        .array(z.object({ posicion: z.number().int().min(1).max(20), texto: z.string().trim().min(1).max(500) }))
        .max(19)
        .optional(),
    })
    .optional(),
  confirmar_perdida: z.boolean().optional(),
  /**
   * Es una derivada de la rejilla que guarda tal cual: se guarda en ESTE nivel
   * y antes se comprueba que cabe en él (su decisión del 15-oct, 2).
   */
  derivada: z.boolean().optional(),
  /** En un nivel lleno: el peldaño de máquina que él elige sustituir (`workout_id`). */
  sustituir: z.number().int().positive().optional(),
});

export type EscribirEntrenoInput = z.input<typeof escribirSchema>;

/** Una pieza creada al guardar, con lo que había colgado antes en su hueco. */
interface PiezaCreada {
  session_id: string;
  kind: "warmup" | "cooldown";
  puntero_antes: string | null;
  /** Ya existía (misma firma) y se ha reusado: deshacer solo la descuelga, NUNCA la borra. */
  reusada?: boolean;
}

/** Los suaves entre bloques del peldaño (M16): los huecos de antes y las piezas que se crearon. */
export interface SuavesDelGuardado {
  antes: EnlaceDeSuave[];
  creadas: Array<{ session_id: string; reusada?: boolean }>;
}

export interface TokenDeshacer {
  zone_code: string;
  escrito: Pick<PeldanoEscrito, "block_id" | "workout_id" | "bloque_creado" | "antes" | "cabecera_antes" | "escrito_en">;
  /** Ausente en los avisos de antes del 21-dic y si no se tocaron los suaves. */
  suaves?: SuavesDelGuardado;
  /** Si sustituyó a uno de máquina en un nivel lleno: deshacer lo devuelve de su archivo. */
  sustitucion?: Sustitucion;
  piezas: PiezaCreada[];
  /** El bloque estaba marcado «es el entreno completo» antes de colgarle piezas. */
  entero_antes: boolean;
}

export interface EntrenoEscrito {
  block_id: number;
  workout_id: number;
  variation_index: number;
  /** Se ha guardado en N10: el panel OFRECE bajar a los otros niveles (nunca solo). */
  ofrecer_bajar: boolean;
  /** Piezas guardadas y colgadas del nivel. */
  piezas: Array<{ kind: "warmup" | "cooldown"; name: string }>;
  /** Algo salió bien a medias y hay que decirlo (p. ej. la pieza no se pudo colgar). */
  aviso?: string;
  /** Ha entrado en el sitio de uno de máquina (nivel lleno). */
  sustituyo: boolean;
  deshacer: TokenDeshacer;
  /** Su fila en «Últimos cambios» (`null` sin historial): el «Deshacer» del toast la reclama. */
  cambio_id: string | null;
}

const NOMBRE_PIEZA: Record<"warmup" | "cooldown", string> = {
  warmup: "Calentamiento",
  cooldown: "Vuelta a la calma",
};

export async function escribirEntreno(
  input: EscribirEntrenoInput,
): Promise<ActionResult<EntrenoEscrito>> {
  return escribirEntrenoDentro(input, true);
}

/** Lo de `escribirEntreno`; `apuntar` = dejarlo en «Últimos cambios» (un lote se apunta entero, una vez). */
async function escribirEntrenoDentro(
  input: EscribirEntrenoInput,
  apuntar: boolean,
): Promise<ActionResult<EntrenoEscrito>> {
  const user = await requireCoach();
  const parsed = escribirSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const { destino, texto, origen, piezas, confirmar_perdida, derivada, sustituir, ...coord } = parsed.data;
  const supabase = await createClient();
  const celdaCoord = {
    discipline_code: coord.discipline_code,
    zone_code: coord.zone_code,
    objective_code: coord.objective_code,
  };

  try {
    // ── UNA DERIVADA TAL CUAL: ¿cabe en este nivel? (su decisión 2) ────────
    // La rejilla ya no la ofrece si no cabe; esto es la red por si la celda ha
    // cambiado desde que la pintó. Lo que él escribe o toca no se para aquí.
    if (derivada && origen === "propuesta") {
      const celda = await leerCeldaDerivable(supabase, celdaCoord);
      if (!celda.ok) return { ok: false, error: celda.error };
      const fuera = fueraDeSuNivel(celda.data, coord.level_n, texto);
      if (fuera) return { ok: false, error: fuera };
    }

    let escrito: PeldanoEscrito;
    let sustitucion: Sustitucion | undefined;
    const avisos: string[] = [];
    if (destino === "nuevo") {
      // UNO NUEVO del nivel, con la regla del tope de diez (la de L1, la misma
      // que el plan): en un nivel lleno entra en el sitio de uno de máquina.
      const r = await escribirSemillaDelPlan(
        supabase,
        user.id,
        celdaCoord,
        coord.level_n,
        texto,
        ORIGEN_A_SOURCE[origen],
        sustituir,
      );
      if (!r.ok) return { ok: false, error: r.error, ...(r.nivel_lleno ? { nivel_lleno: r.nivel_lleno } : {}) };
      escrito = r.data;
      sustitucion = r.sustitucion;
    } else {
      // Su sitio: el bloque del nivel y su `variation_index` dentro. El bloque 1
      // va por la coordenada, como siempre; otro, por su número.
      const sitio = sitioEnElNivel(destino);
      const out = await escribirPeldanoCore(
        supabase,
        user.id,
        coord,
        sitio.variation_index,
        texto,
        ORIGEN_A_SOURCE[origen],
        { confirmarPerdida: confirmar_perdida, ...(sitio.bloque_n > 1 ? { bloqueN: sitio.bloque_n } : {}) },
      );
      if (!out.ok) {
        return {
          ok: false,
          error: out.error,
          ...(out.perdida ? { perdida: out.perdida } : {}),
        };
      }
      escrito = out.data;
      if (out.aviso) avisos.push(out.aviso);
    }

    /* ── LAS PIEZAS: calentamiento y vuelta a la calma del texto ───────────
       Se cuelgan del NIVEL (un `workout_blocks` es un nivel de una celda), por
       la acción que ya lo hacía (`saveWarmupsToLibrary`). Antes se fotografían
       los dos punteros para que deshacer deje colgado lo que estaba. */
    const creadas: PiezaCreada[] = [];
    const guardadas: EntrenoEscrito["piezas"] = [];
    let enteroAntes = false;
    const pedidas: Array<{ kind: "warmup" | "cooldown"; partes: string[] }> = [
      { kind: "warmup" as const, partes: piezas?.calentamiento ?? [] },
      { kind: "cooldown" as const, partes: piezas?.vuelta ?? [] },
    ].filter((p) => p.partes.length > 0);

    if (pedidas.length > 0) {
      const { data: punteros, error: punterosErr } = await supabase
        .from("workout_blocks")
        .select("default_warmup_session_id, default_cooldown_session_id, is_whole_workout")
        .eq("id", escrito.block_id)
        .maybeSingle();
      if (punterosErr || !punteros) {
        avisos.push("El entreno se ha guardado, pero no se ha podido leer el nivel para colgarle las piezas.");
      } else {
        enteroAntes = punteros.is_whole_workout === true;
        for (const p of pedidas) {
          const name = `${NOMBRE_PIEZA[p.kind]} · ${coord.zone_code} · N${coord.level_n}`;
          const res = await saveWarmupsToLibrary({
            discipline_code: coord.discipline_code,
            kind: p.kind,
            attach_to_block_id: escrito.block_id,
            reusar_por_firma: true,
            proposals: [
              {
                name,
                text: p.partes.join(" + "),
                series: p.partes.map((t) => ({ text: t })),
              },
            ],
          });
          if (!res.ok) {
            avisos.push(`El entreno se ha guardado, pero ${NOMBRE_PIEZA[p.kind].toLowerCase()} no: ${res.error}`);
            continue;
          }
          const sesion = res.data?.saved[0];
          if (!sesion) continue;
          creadas.push({
            session_id: sesion.session_id,
            kind: p.kind,
            puntero_antes:
              p.kind === "warmup" ? punteros.default_warmup_session_id : punteros.default_cooldown_session_id,
            ...(sesion.reusada ? { reusada: true } : {}),
          });
          guardadas.push({ kind: p.kind, name });
          if (res.data?.attach_warning) avisos.push(res.data.attach_warning);
        }
      }
    }

    /* ── LOS SUAVES ENTRE BLOQUES: piezas del PELDAÑO (M16) ─────────────── */
    const suaves = await guardarSuavesDelPeldano(
      escrito.workout_id,
      piezas?.suaves ?? suavesDeLaPrincipal(texto, coord.discipline_code),
      { ...coord, texto },
    );
    if (suaves.aviso) avisos.push(suaves.aviso);

    updateTag(`library:blocks:${user.id}`);
    revalidatePath("/library", "layout");

    const deshacer: TokenDeshacer = {
      zone_code: coord.zone_code,
      escrito: {
        block_id: escrito.block_id,
        workout_id: escrito.workout_id,
        bloque_creado: escrito.bloque_creado,
        antes: escrito.antes,
        cabecera_antes: escrito.cabecera_antes,
        ...(escrito.escrito_en ? { escrito_en: escrito.escrito_en } : {}),
      },
      ...(sustitucion ? { sustitucion } : {}),
      ...(suaves.token ? { suaves: suaves.token } : {}),
      piezas: creadas,
      entero_antes: enteroAntes,
    };
    // El sitio que se ENSEÑA lleva el nivel; la CLAVE de sitio es la celda sin
    // nivel, la misma que «Bajar a otros niveles» (M14): así deshacer este
    // guardado avisa de lo que se bajó desde él (`loQueArrastra`).
    const cambio_id = !apuntar ? null : await apuntarCambio(supabase, {
      ambito: "biblioteca",
      tipo: TIPO_ESCRIBIR_ENTRENO,
      que: `${sustitucion ? "Sustituido" : "Guardado"} en ${dondeEnLaBiblioteca(coord)} como #${escrito.variation_index}`,
      donde: dondeEnLaBiblioteca({ ...coord, level_n: null }),
      deshacer,
    });

    return {
      ok: true,
      data: {
        block_id: escrito.block_id,
        workout_id: escrito.workout_id,
        variation_index: escrito.variation_index,
        // Desde cualquier nivel hacia abajo (su decisión del 20-dic), no solo desde N10.
        ofrecer_bajar: coord.level_n > Math.min(...SCAFFOLD_LEVELS),
        piezas: guardadas,
        ...(avisos.length > 0 ? { aviso: avisos.join(" ") } : {}),
        sustituyo: sustitucion != null,
        deshacer,
        cambio_id,
      },
    };
  } catch (err) {
    // Una excepción NO puede romper el contrato: sin esto el panel se quedaría
    // en «Guardando…» para siempre.
    console.error("[escribirEntreno]", err);
    return { ok: false, error: "No se ha podido guardar el entreno. Inténtalo de nuevo." };
  }
}

/* -------------------------------------------------------------------------- */
/* Deshacer                                                                    */
/* -------------------------------------------------------------------------- */

const fotoSchema = z.object({
  workout_id: z.number().int().positive(),
  description: z.string().nullable(),
  structure: z.unknown(),
  structure_status: z.string().nullable(),
  source: z.string().nullable(),
  execution_notes: z.string().nullable(),
  metrics_computed_at: z.string().nullish(),
});

const deshacerSchema = z.object({
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  escrito: z.object({
    block_id: z.number().int().positive(),
    workout_id: z.number().int().positive(),
    bloque_creado: z.boolean(),
    antes: fotoSchema.nullable(),
    cabecera_antes: z
      .object({
        structure: z.unknown(),
        target_duration_seconds: z.number().nullable(),
        target_volume_meters: z.number().nullable(),
      })
      .nullable(),
    escrito_en: z.string().nullish(),
  }),
  suaves: z
    .object({
      antes: z.array(z.object({ posicion: z.number().int().min(1).max(20), session_id: z.string().uuid() })).max(20),
      creadas: z.array(z.object({ session_id: z.string().uuid(), reusada: z.boolean().optional() })).max(20),
    })
    .optional(),
  piezas: z
    .array(
      z.object({
        session_id: z.string().uuid(),
        kind: z.enum(["warmup", "cooldown"]),
        puntero_antes: z.string().uuid().nullable(),
        reusada: z.boolean().optional(),
      }),
    )
    .max(2),
  entero_antes: z.boolean(),
  sustitucion: sustitucionSchema.optional(),
});

const cambioIdSchema = z.string().uuid().nullish();

export async function deshacerEscribirEntreno(
  token: TokenDeshacer,
  cambioId?: string | null,
): Promise<ActionResult<DeshechoEntreno>> {
  const user = await requireCoach();
  const c = cambioIdSchema.safeParse(cambioId);
  if (!c.success) return { ok: false, error: "No se puede deshacer: cambio no válido." };
  const supabase = await createClient();
  return deshacerUnaVez(supabase, user.id, c.data, () => deshacerEscribirEntrenoDentro(token));
}

/** Lo deshecho. `aviso`: la casilla ya está como estaba, pero algo de las piezas no se ha podido quitar. */
export interface DeshechoEntreno {
  aviso?: string;
}

/** Lo de `deshacerEscribirEntreno`, sin reclamar la fila (lo hace quien llama: uno suelto o el lote). */
async function deshacerEscribirEntrenoDentro(token: TokenDeshacer): Promise<ActionResult<DeshechoEntreno>> {
  const user = await requireCoach();
  const parsed = deshacerSchema.safeParse(token);
  if (!parsed.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const t = parsed.data;
  const supabase = await createClient();

  try {
    // 0. ANTES de tocar nada: si deshacer borraría un peldaño nuevo que ya
    //    está en el plan de un atleta o de un grupo, no se hace (nada a medias).
    if (!t.sustitucion) {
      const libre = await peldanoNuevoEnUso(supabase, t.escrito);
      if (!libre.ok) return { ok: false, error: libre.error };
    }

    // 1. PRIMERO el peldaño (y la cabecera, y el bloque si nació con esta
    //    escritura); si entró en el sitio de uno de máquina, ése vuelve de su
    //    archivo. Si falla, no se ha tocado ninguna pieza: se puede reintentar.
    //    Si encima hay otro guardado en la casilla, se niega aquí (M15).
    const res = t.sustitucion
      ? await deshacerSustituciones(supabase, [t.sustitucion], t.zone_code)
      : await deshacerPeldanoCore(supabase, t.escrito, t.zone_code);
    if (!res.ok) return { ok: false, error: res.error };

    // 2. Las piezas, ya con la casilla como estaba. Lo que falle aquí NO
    //    vuelve atrás lo de arriba: se dice en `aviso` y el cambio queda
    //    deshecho (reintentarlo pisaría la casilla otra vez).
    const avisos: string[] = [];
    // El peldaño sigue si tenía foto de antes; si era nuevo se ha borrado (y
    // con él sus huecos, `on delete cascade`), y si el bloque nació con esta
    // escritura puede haberse ido también.
    const peldanoSigue = t.escrito.antes != null;
    let bloqueSigue = true;
    if (t.escrito.bloque_creado) {
      const { data: b, error: bErr } = await supabase
        .from("workout_blocks")
        .select("id")
        .eq("id", t.escrito.block_id)
        .maybeSingle();
      bloqueSigue = Boolean(b) || Boolean(bErr);
    }

    // 2a. Calentamiento y vuelta a la calma: borrar la creada (el FK deja el
    //     puntero a NULL) y volver a colgar la que había. Solo se borran
    //     piezas SUYAS recién creadas y que nadie más usa: desde las piezas
    //     compartidas por firma, otro nivel o una sesión de atleta puede
    //     llevar ya la misma; entonces solo se descuelga, como una reusada.
    for (const p of t.piezas) {
      const nombre = NOMBRE_PIEZA[p.kind].toLowerCase();
      let soloDescolgar = p.reusada === true;
      if (!soloDescolgar) {
        const usos = await usosDeLaPieza(supabase, p.session_id, { exceptoBloque: t.escrito.block_id });
        // Si no se puede comprobar, lo prudente es no borrarla.
        soloDescolgar = !usos.ok || usos.total > 0;
      }
      if (!soloDescolgar) {
        const { error } = await supabase
          .from("workout_sessions")
          .delete()
          .eq("id", p.session_id)
          .eq("owner_user_id", user.id);
        if (error) avisos.push(`No he podido quitar ${nombre} que se creó al guardar.`);
      }
      // Se descuelga del nivel (vuelve la de antes). Borrada y sin nada antes,
      // el FK ya lo ha dejado vacío; sin bloque, no hay nada que colgar.
      if (bloqueSigue && (soloDescolgar || p.puntero_antes)) {
        const r = await updateBlockWarmupCooldown({
          blockId: t.escrito.block_id,
          ...(p.kind === "warmup"
            ? { default_warmup_session_id: p.puntero_antes }
            : { default_cooldown_session_id: p.puntero_antes }),
        });
        if (!r.ok) avisos.push(`No he podido devolver ${nombre} que tenía el nivel: ${r.error}`);
      }
    }
    if (bloqueSigue && t.entero_antes && t.piezas.length > 0 && !t.escrito.bloque_creado) {
      const r = await updateBlockWarmupCooldown({ blockId: t.escrito.block_id, is_whole_workout: true });
      if (!r.ok) avisos.push(`No he podido volver a marcar el nivel como entreno completo: ${r.error}`);
    }

    // 2b. Los suaves entre bloques (M16): el peldaño vuelve a sus huecos de
    //     antes y las piezas creadas se borran si nadie más las usa (la misma
    //     regla que el calentamiento).
    if (t.suaves) {
      let huecosDevueltos = true;
      if (peldanoSigue) {
        const r = await colgarSuaves(supabase, t.escrito.workout_id, t.suaves.antes);
        if (!r.ok) {
          huecosDevueltos = false;
          avisos.push(`${r.error} Revisa los suaves del peldaño.`);
        }
      }
      for (const c of t.suaves.creadas) {
        if (c.reusada || !huecosDevueltos) continue;
        const usos = await usosDeLaPieza(supabase, c.session_id);
        if (!usos.ok || usos.total > 0) continue;
        const { error } = await supabase
          .from("workout_sessions")
          .delete()
          .eq("id", c.session_id)
          .eq("owner_user_id", user.id);
        if (error) avisos.push("No he podido quitar un suave entre bloques que se creó al guardar.");
      }
    }

    updateTag(`library:blocks:${user.id}`);
    revalidatePath("/library", "layout");
    return {
      ok: true,
      data: avisos.length > 0 ? { aviso: `La casilla ha vuelto a como estaba, pero: ${avisos.join(" ")}` } : {},
    };
  } catch (err) {
    console.error("[deshacerEscribirEntreno]", err);
    return { ok: false, error: "No se ha podido deshacer. Revisa la casilla." };
  }
}

/* -------------------------------------------------------------------------- */
/* Los suaves entre bloques del peldaño (M16)                                  */
/* -------------------------------------------------------------------------- */

/**
 * Guarda cada suave de la principal como pieza `suave` (reusando la igual por
 * su firma) y deja los huecos del peldaño exactamente así. Nunca tumba el
 * guardado: lo que no sale se dice en `aviso`. `token` = lo que necesita
 * deshacer; ausente si no se ha tocado nada (sin tabla, o sin suaves ni antes
 * ni ahora).
 */
async function guardarSuavesDelPeldano(
  workoutId: number,
  pedidos: ReadonlyArray<{ posicion: number; texto: string }>,
  c: { discipline_code: (typeof DISCIPLINE_CODES)[number]; zone_code: string; level_n: number; texto: string },
): Promise<{ token?: SuavesDelGuardado; aviso?: string }> {
  const supabase = await createClient();
  const antes = await leerEnlacesDeSuaves(supabase, workoutId);
  if (!antes.ok) return { aviso: `El entreno se ha guardado, pero los suaves entre bloques no: ${antes.error}` };
  if (!antes.disponible) return {};
  // Solo lo que de verdad está en el texto, un hueco una vez.
  const vistos = new Set<number>();
  const suaves = pedidos.filter((p) => {
    if (vistos.has(p.posicion) || !c.texto.includes(p.texto)) return false;
    vistos.add(p.posicion);
    return true;
  });
  if (suaves.length === 0 && antes.enlaces.length === 0) return {};

  const enlaces: EnlaceDeSuave[] = [];
  const creadas: SuavesDelGuardado["creadas"] = [];
  const avisos: string[] = [];
  for (const s of suaves) {
    const name = `Suave entre bloques · ${s.texto} · ${c.zone_code} · N${c.level_n}`.slice(0, 120);
    const res = await saveWarmupsToLibrary({
      discipline_code: c.discipline_code,
      kind: "suave",
      reusar_por_firma: true,
      proposals: [{ name, text: s.texto, series: [{ text: s.texto }] }],
    });
    const sesion = res.ok ? res.data?.saved[0] : undefined;
    if (!sesion) {
      avisos.push(`el suave «${s.texto}» no se ha guardado como pieza${res.ok ? "" : `: ${res.error}`}`);
      continue;
    }
    enlaces.push({ posicion: s.posicion, session_id: sesion.session_id });
    creadas.push({ session_id: sesion.session_id, ...(sesion.reusada ? { reusada: true } : {}) });
  }

  const colgado = await colgarSuaves(supabase, workoutId, enlaces);
  if (!colgado.ok) {
    // Sin colgar, las recién creadas no las usa nadie: fuera.
    for (const k of creadas) {
      if (!k.reusada) await supabase.from("workout_sessions").delete().eq("id", k.session_id);
    }
    return {
      token: { antes: antes.enlaces, creadas: [] },
      aviso: `El entreno se ha guardado, pero los suaves entre bloques no: ${colgado.error}`,
    };
  }
  return {
    token: { antes: antes.enlaces, creadas },
    ...(avisos.length > 0 ? { aviso: `El entreno se ha guardado, pero ${avisos.join("; ")}.` } : {}),
  };
}

/* -------------------------------------------------------------------------- */
/* «Que lo lea la IA» — solo con botón                                         */
/* -------------------------------------------------------------------------- */

const leerConIASchema = z.object({
  texto: z.string().trim().min(1).max(4000),
  discipline_code: z.enum(DISCIPLINE_CODES),
});

export interface LecturaDeLaIA {
  /** Su texto, pasado a SU notación por la IA. Una parte por línea. */
  notacion: string;
  /** Lo que la IA ha dejado fuera de la notación (técnica, sensaciones…). */
  prosa: string;
}

/**
 * La IA TRADUCE; no guarda ni decide. Usa el mismo respaldo con modelo que ya
 * tenía el dictado (`splitDictatedWorkout`, gpt-5-nano por `workout_parse`),
 * forzado porque él lo ha pedido. Lo que devuelve es TEXTO: el panel lo vuelve
 * a pasar por el lector determinista, y es esa lectura —no la de la IA— la que
 * se guarda.
 */
export async function leerConIA(
  input: z.input<typeof leerConIASchema>,
): Promise<ActionResult<LecturaDeLaIA>> {
  await requireCoach();
  const parsed = leerConIASchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  try {
    const split = await splitDictatedWorkout(parsed.data.texto, {
      disciplineCode: parsed.data.discipline_code,
      llm: { model: modelFor("workout_parse") },
      forzarModelo: true,
    });
    const segmentos = (split.segments ?? []).map((s) => s.text.trim()).filter(Boolean);
    if (split.source !== "llm" || segmentos.length === 0) {
      return {
        ok: false,
        error:
          split.warnings.find((w) => w.startsWith("El modelo")) ??
          "La IA no ha sacado ninguna serie de ese texto. Escríbelo tú en tu notación.",
      };
    }
    return { ok: true, data: { notacion: segmentos.join("\n"), prosa: split.notes } };
  } catch (err) {
    console.error("[leerConIA]", err);
    return { ok: false, error: "La IA no ha podido leerlo. Inténtalo de nuevo o escríbelo tú." };
  }
}

/* -------------------------------------------------------------------------- */
/* Varios entrenos a la vez (fase 5): uno detrás de otro, UN «Deshacer»        */
/* -------------------------------------------------------------------------- */

const loteSchema = z.array(escribirSchema).min(1).max(40);

export interface LoteEscrito {
  escritos: Array<{ indice: number; block_id: number; workout_id: number; variation_index: number }>;
  deshacer: TokenDeshacerLote;
  /** Su fila en «Últimos cambios» (`null` sin historial): el «Deshacer» del toast la reclama. */
  cambio_id: string | null;
}

export interface TokenDeshacerLote {
  pasos: TokenDeshacer[];
}

/**
 * Guarda los entrenos del lote por la MISMA regla que uno suelto (cada uno con
 * sus piezas). Todo o nada: si uno falla, se deshacen los ya guardados. Se
 * apunta UNA vez en «Últimos cambios», con un «Deshacer» para todo el lote.
 */
export async function escribirVariosEntrenos(input: EscribirEntrenoInput[]): Promise<ActionResult<LoteEscrito>> {
  await requireCoach();
  const lote = loteSchema.safeParse(input);
  if (!lote.success) return { ok: false, error: lote.error.issues[0]?.message ?? "Datos no válidos." };
  const pasos: TokenDeshacer[] = [];
  const escritos: LoteEscrito["escritos"] = [];
  for (const [indice, e] of lote.data.entries()) {
    const r = await escribirEntrenoDentro(e, false);
    if (!r.ok) {
      // Todo o nada: se deshacen los ya guardados, y si alguno no se deja, se DICE.
      const noDeshechos: string[] = [];
      for (const [i, t] of [...pasos.entries()].reverse()) {
        const d = await deshacerEscribirEntrenoDentro(t);
        if (!d.ok) noDeshechos.unshift(`el ${i + 1}.º (${d.error})`);
      }
      const queda =
        noDeshechos.length === 0
          ? "No ha quedado nada del lote."
          : `No he podido quitar ${noDeshechos.join(", ")}: ${noDeshechos.length === 1 ? "sigue guardado" : "siguen guardados"}.`;
      return { ok: false, error: `El ${indice + 1}.º no se ha guardado: ${r.error} ${queda}` };
    }
    pasos.push(r.data!.deshacer);
    escritos.push({ indice, block_id: r.data!.block_id, workout_id: r.data!.workout_id, variation_index: r.data!.variation_index });
  }
  const deshacer: TokenDeshacerLote = { pasos };
  const supabase = await createClient();
  const n = escritos.length;
  const cambio_id = await apuntarCambio(supabase, {
    ambito: "biblioteca",
    tipo: TIPO_ESCRIBIR_VARIOS,
    que: `Guardados ${n} entreno${n === 1 ? "" : "s"} pegados a la vez`,
    donde: null,
    deshacer,
  });
  return { ok: true, data: { escritos, deshacer, cambio_id } };
}

const deshacerLoteSchema = z.object({ pasos: z.array(z.unknown()).min(1).max(40) });

/** Deshace el lote entero, del último al primero. Con `cambioId` (toast y lista), una vez. */
export async function deshacerEscribirVarios(
  token: TokenDeshacerLote,
  cambioId?: string | null,
): Promise<ActionResult<DeshechoEntreno>> {
  const user = await requireCoach();
  const t = deshacerLoteSchema.safeParse(token);
  const c = cambioIdSchema.safeParse(cambioId);
  if (!t.success || !c.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  return deshacerUnaVez(supabase, user.id, c.data, async (): Promise<ActionResult<DeshechoEntreno>> => {
    const avisos: string[] = [];
    for (const paso of [...t.data.pasos].reverse()) {
      const r = await deshacerEscribirEntrenoDentro(paso as TokenDeshacer);
      if (!r.ok) return r;
      if (r.data.aviso) avisos.push(r.data.aviso);
    }
    return { ok: true, data: avisos.length > 0 ? { aviso: avisos.join(" ") } : {} };
  });
}
