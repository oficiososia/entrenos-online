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
 * Crea una pieza de biblioteca (calentamiento, bloque principal o vuelta a la
 * calma) reutilizando la server action `createPiece` — la MISMA vía que el
 * formulario, por lo que respeta el modelo nuevo (N10, owner_user_id, tags,
 * propuesta de progresión IA).
 *
 * Compuerta de confirmación: con `confirm=false` (por defecto) NO escribe nada;
 * devuelve una previsualización para que el coach la apruebe. Solo con
 * `confirm=true` persiste en la biblioteca.
 */
const createLibraryPiece = tool({
  description:
    "Crea una pieza de biblioteca (warmup | main_block | cooldown) para el coach. " +
    "SIEMPRE llama primero con confirm=false para mostrar una previsualización; " +
    "solo usa confirm=true cuando el coach apruebe explícitamente.",
  inputSchema: z.object({
    kind: z
      .enum(["warmup", "main_block", "cooldown"])
      .describe("Tipo de pieza."),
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
      ...(result.target === "block"
        ? { target: "block" as const, block_id: result.block_id }
        : { target: "session" as const, session_id: result.session_id }),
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
 * Si la coordenada es N10 (canónico), la server action dispara automáticamente
 * la propagación a N1–N9 de la familia (no reimplementada aquí).
 *
 * Compuerta de confirmación: confirm=false devuelve previsualización sin tocar la DB;
 * confirm=true persiste los peldaños.
 */
const editLadder = tool({
  description:
    "Edita la escalera de peldaños de una celda del catálogo (coordenada disciplina + zona + objetivo + nivel). " +
    "Cada peldaño/nivel debe incluir ÚNICAMENTE el bloque principal (\"bloque principal\"), excluyendo estrictamente calentamientos, vueltas a la calma o series auxiliares. " +
    "Si el nivel es N10, la propagación a N1–N9 se dispara automáticamente. " +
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
        will_propagate: level_n === 10,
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
      ...(result.data?.family
        ? {
            propagation: {
              family_id: result.data.family.family_id,
              levels_written: result.data.family.levels_written,
              levels_skipped: result.data.family.levels_skipped,
            },
          }
        : {}),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* propose_family                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Propone una FAMILIA de 10 niveles diseñada directamente por la IA.
 *
 * La IA diseña los 10 niveles como una progresión coherente fácil→difícil:
 * - Mismo ejercicio/estructura en todos los niveles.
 * - N1 = más fácil (menos volumen o más recuperación).
 * - N10 = más exigente (la sesión completa objetivo).
 * - Todos los niveles tienen el MISMO número de peldaños (paralelos).
 * - Escalado progresivo en volumen/repeticiones/distancia/tiempo o recuperación.
 *
 * NO persiste nada: devuelve un objeto de propuesta que el frontend usa para
 * abrir el modal de revisión. El coach revisa los 10 niveles y guarda con
 * `saveFamilyFromProposal` cuando confirma.
 *
 * Usar cuando el coach pida "crear un entrenamiento/bloque para todos los niveles"
 * o una familia. Los peldaños van en notación de texto (p. ej. "8x800Z5 r=2'").
 */
const proposeFamily = tool({
  description:
    "Propone un entreno como una FAMILIA de 10 niveles (N1..N10) diseñados DIRECTAMENTE por la IA como progresión coherente fácil→difícil. " +
    "REGLAS DE DISEÑO: (1) Mismo ejercicio/estructura en todos los niveles — escala volumen/reps/distancia/tiempo y/o recuperación. " +
    "(2) N1 = el más fácil (menos volumen o más recuperación); N10 = el más exigente (bloque principal objetivo, NUNCA sesión completa). " +
    "(3) Todos los niveles deben tener el MISMO número de peldaños (paralelos). " +
    "(4) Los peldaños (variaciones) en la lista de cada nivel representan una escalera de progresión de densidad desde el más fraccionado al más continuo (Peldaño 1 = más fraccionado, Peldaño N = más continuo/desafiante, p. ej. P1: '16x100Z3 r=25\"', P2: '8x200Z3 r=30\"', P3: '4x400Z3 r=35\"', P4: '2x800Z3 r=40\"'), manteniendo aproximadamente el mismo volumen total de trabajo en la zona objetivo. " +
    "TODOS los peldaños de todos los niveles deben estar en la zona indicada por zone_code. No mezcles diferentes zonas en los peldaños. NUNCA uses los peldaños para representar calentamiento, serie principal y soltado; solo deben representar variantes de densidad del bloque principal. " +
    "(5) Los peldaños van en notación de texto, p. ej. '8x800Z5 r=2\\'', y deben incluir ÚNICAMENTE el bloque principal, excluyendo calentamientos, vueltas a la calma o series auxiliares. " +
    "(6) La escalera de peldaños debe terminar cuando se alcanza el bloque continuo objetivo. NO añadas peldaños extra una vez llegado al peldaño más continuo — la escalera está completa en ese punto. El número de peldaños lo dicta la progresión natural de fraccionado a continuo. " +
    "OBJETIVO (objective_code) — INFERENCIA OBLIGATORIA: " +
    "desarrollo_progresion si el coach menciona 'umbral', 'VO2', 'progresión', 'desarrollo de [zona]', escalera fraccionado→continuo — ejemplo: 'familia Z4 natación, desarrollo de umbral' → objective_code='desarrollo_progresion'. " +
    "desarrollo_habilidad para series sostenidas o trabajo técnico con calidad. " +
    "desarrollo_activar para sesiones de activación/recuperación activa de bajo volumen. " +
    "mantenimiento para microciclos de descarga o conservar adaptación. " +
    "desarrollo_generico es ÚLTIMO RECURSO: NUNCA lo uses si el coach menciona umbral, VO2, progresión o zona concreta. " +
    "REALISMO DE DISTANCIAS — NATACIÓN: distancias por repetición DEBEN ser múltiplos limpios de 25 m (50/100/200/300/400/500…). NUNCA uses distancias como 217/220/225/233 m. Para escalar volumen entre niveles ajusta el NÚMERO DE REPETICIONES (no la distancia), aceptando ±10% de variación de volumen. El peldaño continuo final es 1×N, NUNCA 2×N. Incorrecto: N5=5×220, N6=6×217. Correcto: N5=5×200, N6=6×200. CARRERA/CICLISMO: usa distancias y tiempos redondos (400/800/1000 m, 3'/5'/8'…), nunca fracciones arbitrarias. " +
    "NO escribe nada: el coach revisa los 10 niveles en un modal y guarda cuando confirma. " +
    "Usar cuando el coach pida 'crear un entrenamiento/bloque para todos los niveles' o una familia. " +
    "OBLIGATORIO: Llama a esta herramienta de inmediato si el coach pide un entreno 'para todos los niveles', 'para todos los atletas', o una 'familia'. No intentes describir o proponer la progresión de niveles en texto plano en la conversación; hazlo directamente a través del JSON de esta herramienta.",
  inputSchema: z.object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .describe("Nombre del entreno (común a toda la familia)."),
    discipline_code: z
      .enum(["natacion", "ciclismo", "carrera"])
      .describe("Disciplina del entreno."),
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
        "(1) desarrollo_progresion: CUALQUIER mención de 'umbral', 'VO2', 'progresión', 'desarrollo de zona/Z4/Z5', escalera fraccionado→continuo. Ejemplo: 'familia Z4 desarrollo de umbral' → desarrollo_progresion. NUNCA uses desarrollo_generico cuando el coach menciona umbral, VO2, progresión o zona concreta. " +
        "(2) desarrollo_habilidad: series sostenidas en zona, 'habilidad de mantener', trabajo técnico con calidad. " +
        "(3) desarrollo_activar: volumen bajo + mucho descanso, 'activación', 'recuperación activa', Z1–Z2 pre-competición. " +
        "(4) mantenimiento: descarga, conservar adaptación sin sobrecarga, microciclo de mantenimiento. " +
        "(5) desarrollo_generico: ÚLTIMO RECURSO, solo si el coach no da ninguna intención de desarrollo ni menciona zona, umbral, VO2 ni progresión.",
      ),
    levels: z
      .array(
        z.object({
          level_n: z
            .number()
            .int()
            .min(1)
            .max(10)
            .describe("Número de nivel (1 = más fácil, 10 = más exigente)."),
          peldanos: z
            .array(z.string().trim().min(1).max(4000))
            .min(1)
            .describe(
              "Peldaños del entreno en este nivel, en notación de texto del catálogo, p. ej. ['4x800Z5 r=2\\'30\"']. " +
              "Deben representar una escalera de densidad desde el más fraccionado (Peldaño 1) al más continuo (Peldaño N), manteniendo aproximadamente el mismo volumen total de trabajo en la zona objetivo. " +
              "TODOS los peldaños deben estar estrictamente en la zona especificada por zone_code (no mezclar zonas). " +
              "Deben incluir ÚNICAMENTE el bloque principal, excluyendo calentamientos, vueltas a la calma o series auxiliares. " +
              "NUNCA uses los peldaños para representar calentamiento, serie principal y soltado de forma secuencial. " +
              "Todos los niveles deben tener el mismo número de peldaños. " +
              "La escalera termina naturalmente al alcanzar el bloque continuo — no añadir peldaños extra después. " +
              "REALISMO DE DISTANCIAS — NATACIÓN: distancias por repetición DEBEN ser múltiplos de 25 m (50/100/200/400…). NUNCA uses distancias como 217/220/225 m. Para escalar volumen entre niveles ajusta el número de reps, no la distancia. El peldaño continuo final es 1×N, NUNCA 2×N. CARRERA/CICLISMO: usa distancias y tiempos redondos (400/800/1000 m, 3'/5'/8'…), nunca fracciones arbitrarias.",
            ),
        }),
      )
      .length(10)
      .describe(
        "Exactamente 10 niveles (N1..N10), ordenados de menor a mayor dificultad. N1 = más fácil, N10 = más exigente. Misma estructura/ejercicio en todos; escala volumen, reps, distancia, tiempo o recuperación progresivamente. Cada nivel debe contener ÚNICAMENTE el bloque principal (bloque principal), sin calentamientos, vueltas a la calma ni series auxiliares.",
      ),
  }),
  execute: async ({ name, discipline_code, zone_code, objective_code, levels }) => {
    // Generar resumen legible basado en los peldaños de N10 (nivel más exigente)
    const n10 = levels.find((l) => l.level_n === 10);
    const summaryPeldanos = n10
      ? n10.peldanos
          .map((p, i) => `P${i + 1}: ${p.length > 80 ? p.slice(0, 80) + "…" : p}`)
          .join(" | ")
      : levels[levels.length - 1]?.peldanos
          .map((p, i) => `P${i + 1}: ${p.length > 80 ? p.slice(0, 80) + "…" : p}`)
          .join(" | ") ?? "";
    const summary = `N10: ${summaryPeldanos}`;

    // No escribe nada: devuelve propuesta para que el frontend abra el modal
    return {
      proposal: "family" as const,
      name,
      discipline_code,
      zone_code,
      objective_code,
      levels,
      summary,
    };
  },
});

export const libraryWriteTools = {
  create_library_piece: createLibraryPiece,
  create_library_session: createLibrarySession,
  edit_ladder: editLadder,
  propose_family: proposeFamily,
} as const;
