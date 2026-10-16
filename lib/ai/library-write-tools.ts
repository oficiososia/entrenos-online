/**
 * Tools de escritura del copiloto de biblioteca (export `libraryWriteTools`): `abrir_escribir_entreno`,
 * `create_library_piece` (solo calentamiento / vuelta a la calma), `create_library_session`
 * y `edit_ladder`.
 * Las monta lib/ai/tools.ts dentro de `chatTools`; el router las asigna según los conjuntos de lib/ai/agent-tools.ts.
 *
 * ── CREAR UN ENTRENO NO LO HACE EL COPILOTO (el entrenador, 2026-10-14) ─────
 * Cuando le piden «créame esto», el copiloto NO escribe: `abrir_escribir_entreno`
 * devuelve el texto y la coordenada, y la tarjeta del chat abre el panel
 * «Escribir un entreno» YA RELLENO — la misma puerta, el mismo lector y el mismo
 * deshacer que usa él a mano. Por eso se retiraron ese día `propose_family` (la IA
 * escribía los diez niveles de golpe, contra su regla «se hace en N10 y se baja
 * con un botón») y la rama `main_block` de `create_library_piece`, que creaba la
 * cabecera de un bloque SIN ningún peldaño.
 */
import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { logEvent } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import { createPiece, type CreatePieceInput } from "@/app/(app)/library/new-piece-actions";
import { createSession } from "@/app/(app)/sessions/actions";
import type { CreateSessionInput } from "@/lib/schemas/sessions";
import { setCatalogLadder } from "@/app/(app)/library/catalog-cell-actions";

/* -------------------------------------------------------------------------- */
/* create_library_piece                                                        */
/* -------------------------------------------------------------------------- */

const blockSchema = z.object({
  reps: z.number().int().positive().describe("Número de repeticiones de este bloque (1 si es continuo)."),
  zone: z.string().min(1).max(10).describe("Código de zona, p. ej. Z1..Z8."),
  duration_s: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Duración por repetición en segundos (si aplica)."),
  volume_m: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Volumen por repetición en metros (si aplica)."),
});

function estimateDurationSeconds(
  blocks: Array<z.infer<typeof blockSchema>>,
): number {
  return blocks.reduce((sum, b) => sum + (b.duration_s ?? 0) * b.reps, 0);
}

function summarizeBlocks(blocks: Array<z.infer<typeof blockSchema>>): string {
  return blocks
    .map((b) => {
      const effort =
        b.duration_s != null
          ? b.duration_s >= 60
            ? `${Math.round(b.duration_s / 60)}'`
            : `${b.duration_s}"`
          : b.volume_m != null
            ? `${b.volume_m}m`
            : "";
      const reps = b.reps > 1 ? `${b.reps}×` : "";
      return `${reps}${effort} ${b.zone}`.trim();
    })
    .join(" | ");
}

/**
 * Crea una pieza de biblioteca (calentamiento o vuelta a la calma) reutilizando
 * la server action `createPiece` — la MISMA vía que el formulario.
 *
 * El entreno PRINCIPAL ya no se crea por aquí: la rama `main_block` creaba la
 * cabecera de un bloque sin peldaños (no salía en la rejilla) y se retiró el
 * 2026-10-14. Para eso está `abrir_escribir_entreno`.
 *
 * Compuerta de confirmación: con `confirm=false` (por defecto) NO escribe nada;
 * devuelve una previsualización para que el coach la apruebe. Solo con
 * `confirm=true` persiste en la biblioteca.
 */
const createLibraryPiece = tool({
  description:
    "Crea una pieza de calentamiento (warmup) o vuelta a la calma (cooldown) para el coach. " +
    "NUNCA para el entreno principal de un bloque: para eso usa abrir_escribir_entreno. " +
    "SIEMPRE llama primero con confirm=false para mostrar una previsualización; " +
    "solo usa confirm=true cuando el coach apruebe explícitamente.",
  inputSchema: z.object({
    kind: z
      .enum(["warmup", "cooldown"])
      .describe("Tipo de pieza: calentamiento o vuelta a la calma."),
    name: z.string().trim().min(1).max(120).describe("Nombre de la pieza."),
    discipline_code: z
      .enum(["natacion", "ciclismo", "carrera"])
      .describe("Disciplina."),
    blocks: z
      .array(blockSchema)
      .min(1)
      .describe("Bloques/series que componen la estructura."),
    notes: z.string().max(4000).optional().describe("Notas libres opcionales."),
    confirm: z
      .boolean()
      .default(false)
      .describe(
        "false = previsualizar sin escribir; true = crear en la biblioteca.",
      ),
  }),
  execute: async ({ kind, name, discipline_code, blocks, notes, confirm }) => {
    const estimated_duration_s = estimateDurationSeconds(blocks);
    const summary = summarizeBlocks(blocks);

    if (!confirm) {
      return {
        preview: true,
        message:
          "Previsualización (no guardado). Pide confirmación al coach y vuelve a llamar con confirm=true para crearla.",
        kind,
        name,
        discipline_code,
        blocks,
        summary,
        estimated_duration_s: estimated_duration_s || null,
      };
    }

    const input: CreatePieceInput = {
      kind,
      name,
      discipline_code,
      structure: {
        blocks: blocks.map((b) => ({
          reps: b.reps,
          zone: b.zone,
          duration_s: b.duration_s ?? null,
          volume_m: b.volume_m ?? null,
        })),
      },
      notes,
    };

    const result = await createPiece(input);

    if (!result.ok) {
      logEvent({
        event: "chat.library.create_piece",
        level: "warn",
        status: "error",
        kind,
      });
      return { created: false, error: result.error };
    }

    logEvent({
      event: "chat.library.create_piece",
      status: "ok",
      kind,
    });

    return {
      created: true,
      kind,
      name,
      discipline_code,
      summary,
      target: "session" as const,
      session_id: result.session_id,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* create_library_session                                                      */
/* -------------------------------------------------------------------------- */

const segmentInputSchema = z.object({
  segment_kind: z
    .enum(["warmup", "main", "cooldown", "transition", "free"])
    .describe("Tipo de segmento dentro de la sesión."),
  workout_id: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Id de un workout existente de la biblioteca (de search_workouts)."),
  custom_description: z
    .string()
    .max(2000)
    .nullable()
    .optional()
    .describe("Descripción libre si el segmento no referencia un workout."),
  duration_seconds: z.number().int().positive().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

/**
 * Crea una sesión compuesta (varios segmentos: warmup/main/cooldown/…) en la
 * biblioteca, vía la server action estable `createSession`. Cada segmento debe
 * llevar un `workout_id` (de search_workouts) o una `custom_description`.
 * Misma compuerta de confirmación que create_library_piece.
 */
const createLibrarySession = tool({
  description:
    "Crea una sesión compuesta de biblioteca (varios segmentos). Cada segmento lleva " +
    "workout_id (de search_workouts) o custom_description. SIEMPRE confirm=false primero " +
    "para previsualizar; confirm=true solo tras aprobación del coach.",
  inputSchema: z.object({
    name: z.string().trim().min(1).max(120).describe("Nombre de la sesión."),
    discipline_code: z
      .enum(["natacion", "ciclismo", "carrera"])
      .describe("Disciplina."),
    segments: z
      .array(segmentInputSchema)
      .min(1)
      .describe("Segmentos en orden (la posición se asigna automáticamente)."),
    notes: z.string().max(2000).optional(),
    confirm: z.boolean().default(false),
  }),
  execute: async ({ name, discipline_code, segments, notes, confirm }) => {
    const summary = segments
      .map(
        (s) =>
          `${s.segment_kind}: ${
            s.workout_id != null
              ? `#${s.workout_id}`
              : s.custom_description?.trim() || "(vacío)"
          }`,
      )
      .join(" → ");

    if (!confirm) {
      return {
        preview: true,
        message:
          "Previsualización (no guardado). Pide confirmación al coach y vuelve a llamar con confirm=true para crearla.",
        name,
        discipline_code,
        segments,
        summary,
      };
    }

    const supabase = await createClient();
    const { data: discRow } = await supabase
      .from("disciplines")
      .select("id")
      .eq("code", discipline_code)
      .maybeSingle();
    if (!discRow) {
      return { created: false, error: "Disciplina no válida." };
    }

    const input: CreateSessionInput = {
      name,
      discipline_id: discRow.id,
      level_id: null,
      notes: notes ?? null,
      segments: segments.map((s, idx) => ({
        position: idx,
        segment_kind: s.segment_kind,
        workout_id: s.workout_id ?? null,
        custom_description: s.custom_description ?? null,
        duration_seconds: s.duration_seconds ?? null,
        volume_meters: null,
        notes: s.notes ?? null,
      })),
    };

    const result = await createSession(input);
    if (!result.ok) {
      logEvent({
        event: "chat.library.create_session",
        level: "warn",
        status: "error",
      });
      return { created: false, error: result.error };
    }

    logEvent({ event: "chat.library.create_session", status: "ok" });
    return {
      created: true,
      name,
      discipline_code,
      summary,
      session_id: result.data?.session_id,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* edit_ladder                                                                  */
/* -------------------------------------------------------------------------- */

const peldanoInputSchema = z.object({
  peldano: z
    .number()
    .int()
    .min(1)
    .max(12)
    .describe("Índice del peldaño (1 = base, hasta 12)."),
  text: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .describe("Descripción del entreno para este peldaño (texto plano en notación del catálogo). Debe incluir ÚNICAMENTE el bloque principal, excluyendo calentamientos, vueltas a la calma o series auxiliares."),
});

/**
 * Edita la escalera de peldaños de una coordenada del catálogo.
 * Envuelve setCatalogLadder de catalog-cell-actions.ts.
 *
 * NO baja a otros niveles (desde el 2026-10-14 guardar nunca propaga): bajar es
 * el botón «Bajar a todos los niveles» de la pantalla del bloque, con su vista
 * previa.
 *
 * Compuerta de confirmación: confirm=false devuelve previsualización sin tocar la DB;
 * confirm=true persiste los peldaños.
 */
const editLadder = tool({
  description:
    "Edita la escalera de peldaños de una celda del catálogo (coordenada disciplina + zona + objetivo + nivel). " +
    "Cada peldaño/nivel debe incluir ÚNICAMENTE el bloque principal (\"bloque principal\"), excluyendo estrictamente calentamientos, vueltas a la calma o series auxiliares. " +
    "NO baja a otros niveles: si el coach quiere, que use el botón «Bajar a todos los niveles» de la pantalla del bloque. " +
    "Para CREAR un entreno nuevo no uses esta tool: usa abrir_escribir_entreno. " +
    "SIEMPRE llama primero con confirm=false para mostrar una previsualización; " +
    "solo usa confirm=true cuando el coach apruebe explícitamente.",
  inputSchema: z.object({
    discipline_code: z
      .enum(["natacion", "ciclismo", "carrera"])
      .describe("Disciplina."),
    zone_code: z
      .string()
      .min(1)
      .max(10)
      .describe("Código de zona, p. ej. Z1..Z8."),
    objective_code: z
      .string()
      .min(1)
      .max(80)
      .describe(
        "Código de objetivo — INFERENCIA OBLIGATORIA: " +
        "desarrollo_progresion si el coach menciona 'umbral', 'VO2', 'progresión', 'desarrollo de zona', escalera fraccionado→continuo. " +
        "desarrollo_habilidad para series sostenidas en zona o trabajo técnico. " +
        "desarrollo_activar para activación/recuperación activa de bajo volumen. " +
        "mantenimiento para microciclos de descarga. " +
        "desarrollo_generico es ÚLTIMO RECURSO: NUNCA si el coach menciona umbral, VO2, progresión o zona concreta.",
      ),
    level_n: z
      .number()
      .int()
      .min(1)
      .max(10)
      .describe("Nivel del atleta (1 = más bajo, 10 = canónico/máximo)."),
    peldanos: z
      .array(peldanoInputSchema)
      .min(1)
      .max(12)
      .describe(
        "Peldaños que componen la escalera. Cada peldaño tiene un índice (1..12) y un texto de entreno. Debe contener ÚNICAMENTE el bloque principal (bloque principal), excluyendo calentamientos, vueltas a la calma o series auxiliares.",
      ),
    confirm: z
      .boolean()
      .default(false)
      .describe(
        "false = previsualizar sin escribir; true = persistir la escalera en la DB.",
      ),
  }),
  execute: async ({
    discipline_code,
    zone_code,
    objective_code,
    level_n,
    peldanos,
    confirm,
  }) => {
    const coordLabel = `${discipline_code} / ${zone_code} / ${objective_code} / N${level_n}`;
    const peldanosSummary = peldanos
      .map((p) => `  P${p.peldano}: ${p.text.slice(0, 80)}${p.text.length > 80 ? "…" : ""}`)
      .join("\n");

    if (!confirm) {
      return {
        preview: true,
        message:
          "Previsualización (no guardado). Pide confirmación al coach y vuelve a llamar con confirm=true para persistir.",
        coord: coordLabel,
        level_n,
        is_canonical: level_n === 10,
        peldanos_count: peldanos.length,
        peldanos_preview: peldanosSummary,
      };
    }

    const result = await setCatalogLadder({
      discipline_code,
      zone_code,
      objective_code,
      level_n,
      peldanos,
    });

    if (!result.ok) {
      logEvent({
        event: "chat.library.edit_ladder",
        level: "warn",
        status: "error",
        coord: coordLabel,
      });
      return { edited: false, error: result.error };
    }

    logEvent({
      event: "chat.library.edit_ladder",
      status: "ok",
      coord: coordLabel,
      level_n,
      peldanos_count: peldanos.length,
      block_id: result.data?.block_id,
    });

    return {
      edited: true,
      coord: coordLabel,
      level_n,
      block_id: result.data?.block_id,
      peldanos_written: result.data?.count,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* abrir_escribir_entreno                                                       */
/* -------------------------------------------------------------------------- */

/**
 * «CRÉAME ESTO» — el copiloto prepara, el entrenador guarda.
 *
 * No escribe nada. Devuelve el texto en SU notación y la coordenada que el
 * copiloto deduce; la tarjeta del chat (`components/chat/escribir-entreno-card.tsx`)
 * pinta un botón que abre el panel «Escribir un entreno» con todo relleno. Allí
 * lo lee el lector determinista, se ve en ámbar lo que no entiende, y guarda él
 * —con deshacer—. Es la misma puerta que usa a mano: no hay un segundo camino de
 * escritura para el entreno principal.
 */
const abrirEscribirEntreno = tool({
  description:
    "Prepara un entreno para que el coach lo guarde en la biblioteca: abre el panel «Escribir un entreno» YA RELLENO. " +
    "Úsala SIEMPRE que el coach pida crear, escribir, meter, guardar o añadir un entreno (o un bloque/peldaño) a la biblioteca, " +
    "en vez de escribirlo tú. NO escribe nada: el coach revisa la lectura y guarda (con deshacer). " +
    "El texto va en la notación del catálogo y puede llevar calentamiento y vuelta a la calma en líneas aparte " +
    "(el panel los separa y los ofrece como piezas). Si no sabes la zona, el objetivo o el nivel, déjalos a null: los elige él. " +
    "Para variantes de un entreno que ya existe, propón el texto aquí también.",
  inputSchema: z.object({
    texto: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .describe("El entreno en notación del catálogo; partes en líneas aparte (calentamiento, serie principal, vuelta a la calma)."),
    discipline_code: z.enum(["natacion", "ciclismo", "carrera"]).describe("Disciplina."),
    zone_code: z.string().max(10).nullable().describe("Zona Z1..Z8 si se sabe; null si no."),
    objective_code: z
      .string()
      .max(80)
      .nullable()
      .describe("Código de objetivo del catálogo si se sabe (p. ej. desarrollo_habilidad); null si no."),
    level_n: z.number().int().min(1).max(10).nullable().describe("Nivel 1..10 si se sabe; null si no."),
    nota: z
      .string()
      .max(400)
      .nullable()
      .describe("Una línea para el coach sobre lo que has preparado; null si no hace falta."),
  }),
  execute: async ({ texto, discipline_code, zone_code, objective_code, level_n, nota }) => {
    logEvent({ event: "chat.library.abrir_escribir_entreno", status: "ok" });
    return {
      abrir: "escribir_entreno" as const,
      texto,
      discipline_code,
      zone_code: zone_code ?? null,
      objective_code: objective_code ?? null,
      level_n: level_n ?? null,
      nota: nota ?? null,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* (retirada) grow_cell_matrix                                                 */
/* -------------------------------------------------------------------------- */
// Hacía crecer la matriz aritmética (columna nueva o fila progresada) con el
// generador de casillas. La rejilla derivada del 15-oct la retiró entera: las
// versiones más fáciles y más difíciles salen de SUS peldaños
// (`lib/library/derivar-nivel.ts`) y se guardan, si él quiere, por
// `abrir_escribir_entreno` → la única puerta.

export const libraryWriteTools = {
  abrir_escribir_entreno: abrirEscribirEntreno,
  create_library_piece: createLibraryPiece,
  create_library_session: createLibrarySession,
  edit_ladder: editLadder,
} as const;
