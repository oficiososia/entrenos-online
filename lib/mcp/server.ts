/**
 * Registro de las tools del servidor MCP de dominio.
 *
 * Una instancia de `McpServer` por PETICIÓN HTTP (el transporte es stateless,
 * ver `app/api/mcp/route.ts`): `buildMcpServer` se llama desde la factory que
 * recibe `createMcpHandler`, con el cliente de Supabase y el id del coach ya
 * resueltos y validados.
 *
 * Convenciones de este catálogo de tools:
 *   · Los parámetros y las claves de respuesta van en ESPAÑOL, como el
 *     dominio (`disciplina`, `zona`, `dureza`, `peldano`). Un modelo que lee
 *     `docs/bd/` y habla con el coach no debería cambiar de idioma a mitad.
 *   · La respuesta es SIEMPRE JSON compacto en un bloque de texto: se
 *     consume por un LLM, no por una persona, así que nada de prosa ni de
 *     indentación que solo gasta tokens.
 *   · Un error de dominio viaja como JSON `{error:{codigo,mensaje,pista}}`
 *     CON `isError: true`, para que el cliente MCP también lo vea como fallo
 *     sin tener que mirar dentro del payload.
 *   · Toda lista pagina y tapa a `MAX_LIMIT` (50).
 *   · `annotations.readOnlyHint` distingue de un vistazo las 10 tools de
 *     lectura de la ÚNICA que escribe — y esa solo crea propuestas pending.
 */

import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { McpSupabase } from "@/lib/mcp/client";
import { getAthleteContext, listAthletes } from "@/lib/mcp/athletes";
import { searchCatalog } from "@/lib/mcp/catalog";
import {
  MAX_LIMIT,
  READ_TIMEOUT_MS,
  isToolError,
  runTool,
  withTimeout,
} from "@/lib/mcp/contract";
import { describeDomain, listMethodologies, listPhases, listZones } from "@/lib/mcp/domain";
import { getPlanState } from "@/lib/mcp/plan";
import { proposeAssignment } from "@/lib/mcp/proposals";
import { findRung, measureWorkout } from "@/lib/mcp/workouts";

export const MCP_SERVER_NAME = "entrenos-online";
export const MCP_SERVER_VERSION = "1.0.0";

/* -------------------------------------------------------------------------- */
/* Helpers de respuesta                                                        */
/* -------------------------------------------------------------------------- */

/** Serializa cualquier payload de tool al formato `CallToolResult`. */
export function jsonResult(payload: unknown): CallToolResult {
  const result: CallToolResult = {
    content: [{ type: "text", text: JSON.stringify(payload) }],
  };
  if (isToolError(payload)) result.isError = true;
  return result;
}

/**
 * Envuelve el cuerpo de una tool que habla con la BD: timeout + captura de
 * cualquier excepción + serialización. `READ_TIMEOUT_MS` vale también para
 * `propose_assignment` — es un INSERT de una fila, no un trabajo largo; lo
 * único que necesita más tiempo es la generación con LLM, que lleva su propio
 * `GENERATE_TIMEOUT_MS` dentro de `findRung`.
 */
async function dbTool(
  etiqueta: string,
  fn: () => Promise<unknown>,
): Promise<CallToolResult> {
  const payload = await runTool(etiqueta, () =>
    withTimeout(fn(), READ_TIMEOUT_MS, etiqueta),
  );
  return jsonResult(payload);
}

/* -------------------------------------------------------------------------- */
/* Vocabularios reutilizados en los esquemas                                   */
/* -------------------------------------------------------------------------- */

const disciplinaEnum = z.enum(["natacion", "ciclismo", "carrera"]);
const zonaEnum = z.enum(["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]);
const objetivoEnum = z.enum([
  "mantenimiento",
  "desarrollo_activar",
  "desarrollo_habilidad",
  "desarrollo_progresion",
  "desarrollo_generico",
]);
const nivelSchema = z.number().int().min(1).max(10);
const limiteSchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_LIMIT)
  .optional()
  .describe(`Máximo de filas (tope ${MAX_LIMIT}).`);
const uuidSchema = z.string().uuid();
const fechaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, "Formato YYYY-MM-DD");

/**
 * Tope de elementos (miembros de objeto + elementos de array, sumados) que
 * admite el `arguments` de un `tools/call`. Sin tope, un cuerpo enorme y
 * anidado se recorre entero antes de validar el esquema (DoS GHSA-46jr, que el
 * SDK 2.3 solo corta si se pone esta opción). Ninguna tool recibe arrays y la
 * más ancha (`propose_assignment`) tiene 12 campos planos: 256 es holgura de
 * sobra para lo legítimo y corta lo patológico.
 */
export const MCP_MAX_TOOL_INPUT_ELEMENTS = 256;

export interface BuildMcpServerDeps {
  supabase: McpSupabase;
  coachId: string;
}

/* -------------------------------------------------------------------------- */
/* buildMcpServer                                                              */
/* -------------------------------------------------------------------------- */

export function buildMcpServer({ supabase, coachId }: BuildMcpServerDeps): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    {
      maxToolInputElements: MCP_MAX_TOOL_INPUT_ELEMENTS,
      instructions:
        "Servidor de dominio de Entrenos Online (app de UN entrenador de triatlón). Es de LECTURA + PROPUESTA: puedes leer atletas, planes y catálogo, medir entrenos y generar peldaños, pero NUNCA escribes el calendario. La única escritura es propose_assignment, que crea una propuesta 'pending' que el coach acepta o rechaza en la app. Empieza por describe_domain si no conoces el modelo de datos.",
    },
  );

  /* --- 1. Semántica del dominio --------------------------------------- */

  server.registerTool(
    "describe_domain",
    {
      title: "Mapa del dominio",
      description:
        "Resumen compacto del modelo de datos y del vocabulario cerrado (disciplinas, zonas, fases, niveles, patrones de carga, formato de structure). Llámala PRIMERO si no conoces la plataforma.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => jsonResult(describeDomain()),
  );

  server.registerTool(
    "list_methodologies",
    {
      title: "Metodologías de entrenamiento",
      description:
        "Metodologías activas seleccionables en un plan, con cuándo usarlas y cuándo no. La metodología ancla del proyecto es 'cejuela'.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => dbTool("list_methodologies", () => listMethodologies(supabase)),
  );

  server.registerTool(
    "list_phases",
    {
      title: "Fases de periodización",
      description:
        "Catálogo de fases (base, especifico, pico, descarga, transicion, mantenimiento), los códigos legado que aún aceptan las tablas de metodología y los modos de bloque del coach.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => dbTool("list_phases", () => listPhases(supabase)),
  );

  server.registerTool(
    "list_zones",
    {
      title: "Zonas por disciplina",
      description:
        "Zonas Z1..Z8 de cada disciplina con el % del umbral que representan (pct_low/pct_high de zone_definitions).",
      inputSchema: z.object({
        disciplina: disciplinaEnum.optional().describe("Sin ella, devuelve las tres."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ disciplina }) =>
      dbTool("list_zones", () => listZones(supabase, disciplina ?? null)),
  );

  /* --- 2. Atletas ------------------------------------------------------ */

  server.registerTool(
    "list_athletes",
    {
      title: "Roster del entrenador",
      description:
        "Atletas del entrenador con su nivel por disciplina, horas objetivo, próximo evento de prioridad A y CTL/TSB actuales (última foto del PMC).",
      inputSchema: z.object({
        limite: limiteSchema,
        incluir_inactivos: z.boolean().optional(),
        incluir_test: z
          .boolean()
          .optional()
          .describe("Atletas marcados is_test. Por defecto se ocultan."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) =>
      dbTool("list_athletes", () => listAthletes(supabase, coachId, args)),
  );

  server.registerTool(
    "get_athlete_context",
    {
      title: "Ficha del atleta",
      description:
        "Todo lo que hace falta para prescribirle: umbrales y overrides de zona, niveles por disciplina, días disponibles, horas semanales, limitadores, eventos objetivo, CTL/TSB y lesiones activas (si la tabla existe en esta base de datos).",
      inputSchema: z.object({ athlete_id: uuidSchema }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ athlete_id }) =>
      dbTool("get_athlete_context", () =>
        getAthleteContext(supabase, coachId, athlete_id),
      ),
  );

  /* --- 3. Plan --------------------------------------------------------- */

  server.registerTool(
    "get_plan_state",
    {
      title: "Estado del plan",
      description:
        "Estructura del plan (mesociclos con fase, modo del coach, fechas y la mini semana de cada bloque: sus sesiones, o la semana tipo de la temporada si el bloque no tiene la suya), semana actual con horas/ECO planificados y reparto de zonas, avisos del plan y cuántas cosas quedan por validar.",
      inputSchema: z
        .object({
          periodization_id: uuidSchema.optional(),
          athlete_id: uuidSchema
            .optional()
            .describe("Alternativa a periodization_id: devuelve el plan más reciente."),
        })
        .refine((v) => Boolean(v.periodization_id || v.athlete_id), {
          message: "Pasa periodization_id o athlete_id.",
        }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) =>
      dbTool("get_plan_state", () => getPlanState(supabase, coachId, args)),
  );

  /* --- 4. Catálogo y entrenos ------------------------------------------ */

  server.registerTool(
    "search_catalog",
    {
      title: "Buscar en el catálogo",
      description:
        "Peldaños del catálogo por coordenada (disciplina × zona × objetivo × nivel), texto libre y dureza objetivo. Devuelve la dureza medida, densidad, continuidad, piezas y volumen en zona de cada peldaño.",
      inputSchema: z.object({
        disciplina: disciplinaEnum.optional(),
        zona: zonaEnum.optional(),
        objetivo: objetivoEnum.optional(),
        nivel: nivelSchema.optional(),
        dureza_objetivo: z
          .number()
          .min(0)
          .max(1)
          .optional()
          .describe("0 = troceado/blando, 1 = continuo/duro. Ordena por cercanía."),
        dureza_tolerancia: z.number().min(0).max(1).optional(),
        texto: z.string().optional().describe("Full-text español sobre la descripción."),
        limite: limiteSchema,
        offset: z.number().int().min(0).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => dbTool("search_catalog", () => searchCatalog(supabase, args)),
  );

  server.registerTool(
    "measure_workout",
    {
      title: "Medir un entreno",
      description:
        "Mide dureza, densidad, continuidad, piezas, tramo más largo y volumen de una sesión — con el MISMO parser y las mismas métricas que están persistidas en el catálogo. Acepta la notación del entrenador o un árbol de pasos. No toca la base de datos.",
      inputSchema: z.object({
        disciplina: disciplinaEnum,
        descripcion: z
          .string()
          .optional()
          .describe("Notación del entrenador, p. ej. \"10x400 c/6' Z4\". XOR con structure."),
        structure: z
          .unknown()
          .optional()
          .describe("Árbol { version:1, steps:[...] }. XOR con descripcion."),
        zona_objetivo: zonaEnum.optional().describe("Si falta, se infiere de la estructura."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => jsonResult(measureWorkout(args)),
  );

  server.registerTool(
    "find_or_generate_rung",
    {
      title: "Buscar o generar un peldaño",
      description:
        "Busca en el catálogo real un peldaño de esa celda con la dureza pedida y, solo si no hay ninguno dentro de tolerancia, genera uno respetando la mecánica de sus hermanos y la ley dura de la doctrina. NUNCA escribe en la base de datos: lo generado queda pendiente de validación del coach.",
      inputSchema: z.object({
        disciplina: disciplinaEnum,
        zona: zonaEnum,
        objetivo: objetivoEnum,
        nivel: nivelSchema,
        dureza_objetivo: z.number().min(0).max(1),
        tolerancia: z.number().min(0).max(1).optional(),
        volumen_modo: z.enum(["igual", "objetivo"]).optional(),
        volumen_valor: z
          .number()
          .positive()
          .optional()
          .describe("Con volumen_modo='objetivo'. Unidad dominante de la celda (s o m)."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => jsonResult(await runTool("find_or_generate_rung", () => findRung(supabase, args))),
  );

  /* --- 5. La única escritura: PROPUESTA -------------------------------- */

  server.registerTool(
    "propose_assignment",
    {
      title: "Proponer un entreno para un día",
      description:
        "Crea una PROPUESTA pendiente (nunca una asignación real) de un entreno para una fecha del plan de un atleta. El coach la ve en «Propuestas de IA» de la temporada del atleta y decide: al aceptar, la app crea el workout_assignment en una transacción atómica. Pasa workout_id (peldaño del catálogo) o descripcion_libre + disciplina + zona.",
      inputSchema: z
        .object({
          athlete_id: uuidSchema,
          fecha: fechaSchema,
          nota: z
            .string()
            .min(1)
            .max(1000)
            .describe("Por qué este entreno este día. Es lo que lee el coach."),
          workout_id: z.number().int().positive().optional(),
          descripcion_libre: z.string().min(1).max(2000).optional(),
          disciplina: disciplinaEnum.optional(),
          zona: zonaEnum.optional(),
          nivel: nivelSchema.optional(),
          objetivo: objetivoEnum.optional(),
          duracion_min: z.number().positive().max(600).optional(),
          hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u).optional(),
          batch_id: uuidSchema
            .optional()
            .describe("Agrupa propuestas para que el coach acepte la semana de una vez."),
        })
        .refine(
          (v) => Boolean(v.workout_id) !== Boolean(v.descripcion_libre),
          { message: "Pasa exactamente uno: workout_id o descripcion_libre." },
        ),
      annotations: {
        readOnlyHint: false,
        // No destruye nada: crea una fila nueva en la cola de propuestas.
        destructiveHint: false,
        // Llamarla dos veces crea DOS propuestas — el coach vería duplicados.
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      dbTool("propose_assignment", () =>
        proposeAssignment(supabase, coachId, args),
      ),
  );

  return server;
}

/** Nombres de las tools servidas. Fuente única para docs y tests. */
export const MCP_TOOL_NAMES = [
  "describe_domain",
  "list_methodologies",
  "list_phases",
  "list_zones",
  "list_athletes",
  "get_athlete_context",
  "get_plan_state",
  "search_catalog",
  "measure_workout",
  "find_or_generate_rung",
  "propose_assignment",
] as const;
