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
 *
 * ── LAS OTRAS TRES TAMPOCO ESCRIBEN (auditoría de seguridad 13-dic-2026, N1) ──
 * `create_library_piece`, `create_library_session` y `edit_ladder` escribían si
 * el MODELO ponía `confirm=true`. Ya no hay `confirm`: devuelven una PROPUESTA
 * (`lib/ai/library-write-propuesta.ts`) y solo la guarda el botón de la tarjeta
 * del chat (`components/chat/library-write-proposal-card.tsx` →
 * `app/(app)/library/copiloto-escritura-actions.ts`), por las mismas acciones
 * que el formulario. Un texto del atleta metido en el contexto ya no puede
 * hacer escribir al copiloto.
 */
import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { logEvent } from "@/lib/logger";
import {
  datosDeEscaleraSchema,
  datosDePiezaSchema,
  datosDeSesionSchema,
  salidaDePropuesta,
} from "@/lib/ai/library-write-propuesta";

const NO_ESCRIBE =
  "NO escribe nada: prepara una propuesta que el coach ve en una tarjeta y guarda él con un botón. " +
  "No digas que está guardada.";

/* -------------------------------------------------------------------------- */
/* create_library_piece                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Propone una pieza de biblioteca (calentamiento o vuelta a la calma). El botón
 * la crea con `createPiece`, la MISMA vía que el formulario.
 *
 * El entreno PRINCIPAL ya no se crea por aquí: la rama `main_block` creaba la
 * cabecera de un bloque sin peldaños (no salía en la rejilla) y se retiró el
 * 2026-10-14. Para eso está `abrir_escribir_entreno`.
 */
const createLibraryPiece = tool({
  description:
    "Propone una pieza de calentamiento (warmup) o vuelta a la calma (cooldown) para el coach. " +
    "NUNCA para el entreno principal de un bloque: para eso usa abrir_escribir_entreno. " +
    NO_ESCRIBE,
  // `.strict()` no: un `confirm` que el modelo siga mandando se ignora sin romper la llamada.
  inputSchema: datosDePiezaSchema,
  execute: async (input) => {
    const datos = datosDePiezaSchema.parse(input);
    logEvent({ event: "chat.library.create_piece", status: "propuesta", kind: datos.kind });
    return salidaDePropuesta({ accion: "create_library_piece", datos });
  },
});

/* -------------------------------------------------------------------------- */
/* create_library_session                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Propone una sesión compuesta (varios segmentos: warmup/main/cooldown/…). El
 * botón la crea con `createSession`. Cada segmento debe llevar un `workout_id`
 * (de search_workouts) o una `custom_description`.
 */
const createLibrarySession = tool({
  description:
    "Propone una sesión compuesta de biblioteca (varios segmentos). Cada segmento lleva " +
    "workout_id (de search_workouts) o custom_description. " +
    NO_ESCRIBE,
  inputSchema: datosDeSesionSchema,
  execute: async (input) => {
    const datos = datosDeSesionSchema.parse(input);
    logEvent({ event: "chat.library.create_session", status: "propuesta" });
    return salidaDePropuesta({ accion: "create_library_session", datos });
  },
});

/* -------------------------------------------------------------------------- */
/* edit_ladder                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Propone la escalera de peldaños de una coordenada del catálogo. El botón la
 * guarda con `setCatalogLadder`.
 *
 * NO baja a otros niveles (desde el 2026-10-14 guardar nunca propaga): bajar es
 * el botón «Bajar a todos los niveles» de la pantalla del bloque, con su vista
 * previa.
 */
const editLadder = tool({
  description:
    "Propone la escalera de peldaños de una celda del catálogo (coordenada disciplina + zona + objetivo + nivel). " +
    "Cada peldaño/nivel debe incluir ÚNICAMENTE el bloque principal (\"bloque principal\"), excluyendo estrictamente calentamientos, vueltas a la calma o series auxiliares. " +
    "NO baja a otros niveles: si el coach quiere, que use el botón «Bajar a todos los niveles» de la pantalla del bloque. " +
    "Para CREAR un entreno nuevo no uses esta tool: usa abrir_escribir_entreno. " +
    NO_ESCRIBE,
  inputSchema: datosDeEscaleraSchema,
  execute: async (input) => {
    const datos = datosDeEscaleraSchema.parse(input);
    logEvent({ event: "chat.library.edit_ladder", status: "propuesta", level_n: datos.level_n });
    return salidaDePropuesta({ accion: "edit_ladder", datos });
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
