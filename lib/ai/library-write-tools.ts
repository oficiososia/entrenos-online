/**
 * Tools de escritura del copiloto de biblioteca (export `libraryWriteTools`): `abrir_escribir_entreno`,
 * `create_library_piece` (solo calentamiento / vuelta a la calma), `create_library_session`,
 * `edit_ladder` y `grow_cell_matrix`.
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
import {
  escribirCrecimiento,
  planDeCrecimiento,
  proponerCrecimiento,
  type EscribirCrecimientoInput,
  type ProponerCrecimientoInput,
} from "@/app/(app)/library/cell-matrix-write-actions";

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
/* grow_cell_matrix                                                            */
/* -------------------------------------------------------------------------- */

/**
 * CRECER LA REJILLA desde el copiloto: una columna nueva (dosis) o una fila
 * progresada a lo largo del eje de volumen.
 *
 * ── NO HAY UN SEGUNDO GENERADOR AQUÍ, y es lo importante ───────────────────
 * Esta tool no escribe ni una casilla: llama a `planDeCrecimiento`,
 * `proponerCrecimiento` y `escribirCrecimiento`
 * (`app/(app)/library/cell-matrix-write-actions.ts`), que son EXACTAMENTE las
 * mismas tres que usa el cartel de «crecer la rejilla» en pantalla. Con ellas
 * vienen gratis las garantías que costaron sangre y que un motor paralelo
 * habría perdido en silencio:
 *   · el ESQUELETO lo pone la aritmética y el modelo solo pone el recupero
 *     (`lib/ai/cell-matrix-generator.ts`: su primera tirada libre falló en
 *     cuatro cosas y las cuatro eran aritméticas);
 *   · el volumen es la COLUMNA y el reparto la FILA — innegociables, y lo que
 *     no los respete no se escribe;
 *   · las formas se anclan en SUS peldaños de esa celda, no en un vocabulario
 *     inventado (de ahí salían los `24x25` que él señaló);
 *   · el tope de la espina (`workouts_variation_index_check`, 1..10) se
 *     comprueba antes de gastar un token, y se DICE;
 *   · escribe `insertarPeldanos`, que solo INSERTA: no toca `workout_blocks`,
 *     no pisa un peldaño suyo y no propaga a otros niveles.
 *
 * ── LA COMPUERTA ───────────────────────────────────────────────────────────
 * `confirm=false` (por defecto) planea y propone: se ven las casillas que
 * saldrían, con su verificación y sus avisos, y NO se escribe nada.
 * `confirm=true` vuelve a resolver el crecimiento contra la base, vuelve a
 * verificar cada texto y escribe. Su regla, literal: *«se propone y él
 * confirma»*.
 */
const growCellMatrix = tool({
  description:
    "CRECER LA REJILLA de una celda del catálogo: añadir una columna nueva (una dosis de volumen) o " +
    "progresar una fila entera a lo largo del eje de volumen. Úsala cuando el coach, mirando la " +
    "REJILLA ABIERTA del contexto, pida \"añade una columna de 15 minutos\", \"otra dosis más larga/corta\", " +
    "\"hazme una columna más\" o \"progresa la fila 3\". " +
    "El esqueleto (cuántas repeticiones y de qué tamaño) lo pone la aritmética de la rejilla, no tú: " +
    "no escribas los entrenos a mano ni uses edit_ladder para esto. " +
    "SIEMPRE llama primero con confirm=false para enseñar la propuesta; usa confirm=true solo cuando el " +
    "coach la apruebe explícitamente. " +
    "Si la celda ya tiene sus 10 peldaños la rejilla NO puede crecer: díselo, no lo intentes.",
  inputSchema: z.object({
    block_id: z
      .number()
      .int()
      .positive()
      .describe(
        "workout_blocks.id de la celda — es el `bloque #N` de la REJILLA ABIERTA del contexto. Nunca lo inventes.",
      ),
    modo: z
      .enum(["columna", "columna_a_mano", "fila"])
      .describe(
        "columna = otra dosis en el sentido que diga `sentido`, elegida por el motor con el escalón del nivel. " +
          "columna_a_mano = la dosis la da EL COACH (usa esto cuando diga una cantidad concreta: \"de 15 minutos\", \"de 2.400 m\"). " +
          "fila = progresar una fila existente a lo largo del eje de volumen.",
      ),
    // ── LOS TRES CAMPOS DE MODO: SIEMPRE CON UN VALOR NEUTRO ────────────────
    // Cada uno de estos tres solo aplica en UN modo, y en los otros dos el
    // modelo tiene que poder decir «aquí no hay nada». `.nullable().optional()`
    // le da DOS formas de decirlo (omitir el campo, o `null`) y —en los
    // arrays— el `[]` también vale, porque ya no hay `minItems`.
    //
    // Aquí había un `.min(1)` sobre `volumenes`, que viajaba como
    // `"minItems": 1`. Con `modo:"columna"` —que NO usa `volumenes`— el modelo
    // abría el array para decir «vacío» y el esquema no admitía esa frase:
    // `{"modo":"columna","sentido":"arriba","block_id":511,"volumenes":[]}`
    // quedó congelado en `input-streaming` hasta el techo de 128k del modelo,
    // dos veces, 46 y 25 minutos, $2,58 — el 44,3 % del gasto de la app en toda
    // su vida. La restricción no protegía nada: el `execute` de abajo YA
    // comprueba que `volumenes` venga poblado cuando el modo lo pide, y lo dice
    // con la frase entera en vez de con un "Datos no válidos".
    //
    // La regla que sale de ahí, y que `lib/ai/tools-schema.test.ts` cobra a las
    // 40: una restricción de cardinalidad sobre un campo OPCIONAL prohíbe el
    // valor neutro justo en los modos donde el campo no aplica. El mínimo va en
    // el `execute`, que sabe el modo; nunca en el tipo, que no lo sabe.
    sentido: z
      .enum(["arriba", "abajo"])
      .nullable()
      .optional()
      .describe("Solo con modo=columna: hacia dónde crece el eje. Por defecto, arriba."),
    volumenes: z
      .array(z.number().positive())
      .max(4)
      .nullable()
      .optional()
      .describe(
        "Solo con modo=columna_a_mano: las dosis que ha pedido el coach, EN LA UNIDAD DE LA CELDA " +
          "(metros si la rejilla va en metros; SEGUNDOS si va en tiempo — \"15 minutos\" son 900). " +
          "La unidad de la celda está en la REJILLA ABIERTA del contexto. " +
          "En los demás modos, omítelo (o manda `null` o `[]`).",
      ),
    fila: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .describe("Solo con modo=fila: la fila que se progresa, 1-indexada como se lee en pantalla."),
    confirm: z
      .boolean()
      .default(false)
      .describe("false = proponer sin escribir; true = escribir los peldaños que el coach ha aprobado."),
  }),
  execute: async ({ block_id, modo, sentido, volumenes, fila, confirm }) => {
    // LA SEMILLA DEL BLOQUE, no la del modelo. Las tres acciones de crecimiento
    // toman un `workout_id` (el peldaño del que nace la rejilla) y no un
    // `block_id`, porque así resuelven la coordenada contra la base en vez de
    // creérsela. El copiloto solo sabe del bloque —es lo que hay en el
    // contexto—, así que la conversión se hace aquí, con la MISMA regla que la
    // pantalla: el primero de la espina por `variation_index`.
    const supabase = await createClient();
    const { data: semilla, error } = await supabase
      .from("workouts")
      .select("id")
      .eq("block_id", block_id)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("[grow_cell_matrix] fallo leyendo la semilla:", error);
      return { ok: false, error: "No se ha podido leer la celda. La consulta falló." };
    }
    if (!semilla) {
      return {
        ok: false,
        error: `El bloque #${block_id} no tiene ningún peldaño: sin un entreno de partida no hay rejilla que hacer crecer.`,
      };
    }

    // EL MODO SE ARMA AQUÍ, con sus campos obligatorios. Un `modo` sin lo que
    // necesita es un error del modelo y hay que decírselo con la frase entera,
    // no dejar que el zod de la acción devuelva "Datos no válidos".
    let peticion:
      | { modo: "columna"; sentido: "arriba" | "abajo" }
      | { modo: "columna_a_mano"; volumenes: number[] }
      | { modo: "fila"; fila: number };
    if (modo === "columna_a_mano") {
      if (!volumenes || volumenes.length === 0) {
        return {
          ok: false,
          error:
            "Con modo=columna_a_mano hay que pasar `volumenes` con la dosis que ha pedido el coach, en la unidad de la celda.",
        };
      }
      peticion = { modo: "columna_a_mano", volumenes };
    } else if (modo === "fila") {
      // `== null` y no `=== undefined`: ahora `fila` también puede llegar como
      // `null`, que es una de las formas que tiene el modelo de decir «vacío».
      if (fila == null) {
        return { ok: false, error: "Con modo=fila hay que decir qué `fila` se progresa." };
      }
      peticion = { modo: "fila", fila };
    } else {
      peticion = { modo: "columna", sentido: sentido ?? "arriba" };
    }

    const entrada = { workout_id: semilla.id, ...peticion } as ProponerCrecimientoInput;

    /* ── PROPONER: ni una escritura ─────────────────────────────────────── */
    if (!confirm) {
      // El PLAN primero: es la cuenta que se puede enseñar sin gastar un token
      // y la que dice «no cabe» con la frase entera cuando no cabe.
      const plan = await planDeCrecimiento(entrada);
      if (!plan.ok) return { ok: false, error: plan.error };

      const propuesta = await proponerCrecimiento(entrada);
      if (!propuesta.ok) return { ok: false, error: propuesta.error };

      const p = propuesta.data;
      logEvent({
        event: "chat.library.grow_cell_matrix",
        status: "ok",
        phase: "propose",
        block_id,
        modo,
        casillas: p.casillas.length,
      });

      return {
        preview: true,
        message:
          "Propuesta (NO guardada). Enséñasela al coach con su notación y vuelve a llamar con confirm=true solo si la aprueba.",
        block_id,
        coordenada: `${p.coordenada.disciplina} / ${p.coordenada.zona} / ${p.coordenada.objetivo} / N${p.coordenada.nivel}`,
        titulo: p.titulo,
        unidad: p.unidad,
        peldanos_actuales: p.peldanosActuales,
        plazas_libres: p.plazasLibres,
        // Solo lo aprobable: una casilla con violaciones NO se puede escribir y
        // ofrecérsela sería ofrecerle un botón que ya se sabe que no funciona.
        casillas: p.casillas.map((c) => ({
          fila: c.fila,
          col: c.col,
          volumen: c.volumen,
          forma: c.forma,
          texto: c.texto,
          escribible: c.violaciones.length === 0,
          violaciones: c.violaciones,
          avisos: c.avisos,
        })),
        fuera: p.fuera,
        faltantes: p.faltantes,
        avisos: [...p.avisos, ...plan.data.avisosDeLaDosis],
        criterio: p.rationale,
      };
    }

    /* ── ESCRIBIR: solo lo que él acaba de aprobar ──────────────────────── */
    // Los textos NO viajan por el modelo. Se vuelve a proponer y se escribe lo
    // que salga: si el modelo pudiera dictar el texto aquí, la compuerta de
    // confirmación dejaría de proteger nada — él habría aprobado una cosa y se
    // escribiría otra. Y `escribirCrecimiento` los verifica otra vez de todos
    // modos, con la misma vara con la que se generaron.
    const propuesta = await proponerCrecimiento(entrada);
    if (!propuesta.ok) return { ok: false, error: propuesta.error };

    const escribibles = propuesta.data.casillas.filter((c) => c.violaciones.length === 0);
    if (escribibles.length === 0) {
      return {
        ok: false,
        error:
          "Ninguna de las casillas propuestas pasa la verificación, así que no hay nada que escribir. Dile al coach qué ha fallado.",
        violaciones: propuesta.data.casillas.map((c) => ({
          fila: c.fila,
          col: c.col,
          violaciones: c.violaciones,
        })),
      };
    }

    const escrito = await escribirCrecimiento({
      workout_id: semilla.id,
      ...peticion,
      casillas: escribibles.map((c) => ({ fila: c.fila, col: c.col, texto: c.texto })),
    } as EscribirCrecimientoInput);

    if (!escrito.ok) {
      logEvent({
        event: "chat.library.grow_cell_matrix",
        level: "warn",
        status: "error",
        phase: "write",
        block_id,
        modo,
      });
      return { ok: false, error: escrito.error };
    }

    logEvent({
      event: "chat.library.grow_cell_matrix",
      status: "ok",
      phase: "write",
      block_id,
      modo,
      escritas: escrito.data.escritas,
    });

    return {
      ok: true,
      written: true,
      block_id,
      titulo: propuesta.data.titulo,
      escritas: escrito.data.escritas,
      peldanos: escrito.data.peldanos,
      rechazadas: escrito.data.rechazadas,
    };
  },
});

export const libraryWriteTools = {
  abrir_escribir_entreno: abrirEscribirEntreno,
  create_library_piece: createLibraryPiece,
  create_library_session: createLibrarySession,
  edit_ladder: editLadder,
  grow_cell_matrix: growCellMatrix,
} as const;
