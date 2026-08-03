/**
 * Contrato compartido del servidor MCP de dominio (F1 del plan
 * `docs/specs/autoria-directa-entrenador/review-3-en-vivo-y-mcp.md` §4.3).
 *
 * Aquí viven las tres cosas que TODA tool comparte y que, si divergieran,
 * harían el servidor ilegible para el modelo que hay al otro lado:
 *
 *   1. La forma del ERROR. Un LLM no puede reaccionar a un stack trace: cada
 *      fallo se devuelve como `{ error: { codigo, mensaje, pista? } }` con un
 *      `codigo` de un vocabulario CERRADO, para que pueda ramificar sin
 *      parsear prosa (¿reintento con otros parámetros? ¿pido permiso? ¿me
 *      rindo?).
 *   2. Los LÍMITES. Toda tool que devuelva listas pagina y tapa a
 *      `MAX_LIMIT` — el MCP alimenta una ventana de contexto, no una UI con
 *      scroll infinito, y una query sin techo se come el presupuesto de
 *      tokens antes de que el modelo llegue a razonar.
 *   3. El TIEMPO. `withTimeout` acota cualquier espera (BD lenta, generación
 *      con LLM) con un error tipado en vez de dejar la llamada colgada hasta
 *      que el cliente MCP corte por su cuenta y el modelo no sepa por qué.
 *
 * Módulo PURO: sin I/O, sin imports de servidor. Se testea solo.
 */

/* -------------------------------------------------------------------------- */
/* Errores tipados                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Vocabulario cerrado de errores. En español como el resto del dominio
 * (`disciplina`, `zona`, `dureza`…) para que el modelo no tenga que saltar de
 * idioma a media conversación.
 */
export const MCP_ERROR_CODES = [
  /** El recurso no existe (o no es de este coach — indistinguible a propósito). */
  "no_encontrado",
  /** Existe pero no pertenece al coach configurado. */
  "sin_permiso",
  /** Los parámetros no cuadran entre sí (XOR incumplido, rango inválido…). */
  "entrada_invalida",
  /** La consulta a Supabase falló. */
  "error_bd",
  /** La tabla/columna no existe todavía en remoto (fail-soft, ver `optionalQuery`). */
  "tabla_ausente",
  /** El generador (LLM) falló o se pasó de tiempo. */
  "error_generacion",
  /** La operación se agotó por tiempo. */
  "timeout",
] as const;

export type McpErrorCode = (typeof MCP_ERROR_CODES)[number];

export interface McpToolError {
  error: {
    codigo: McpErrorCode;
    mensaje: string;
    /** Qué puede hacer el modelo a continuación. Opcional pero muy recomendable. */
    pista?: string;
  };
}

/** Construye un error de tool. Único camino: nunca se lanza una excepción cruda al cliente. */
export function toolError(
  codigo: McpErrorCode,
  mensaje: string,
  pista?: string,
): McpToolError {
  return { error: pista ? { codigo, mensaje, pista } : { codigo, mensaje } };
}

/** Type guard: ¿este resultado de tool es un error? */
export function isToolError(value: unknown): value is McpToolError {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof (value as McpToolError).error?.codigo === "string"
  );
}

/**
 * Traduce un error de PostgREST a un error de tool.
 *
 * `42P01` (undefined_table) y `PGRST205` (tabla ausente del schema cache) son
 * el caso FAIL-SOFT documentado en `docs/bd/DATABASE_SCHEMA.md` §0: hay tablas
 * que existen en unas ramas/entornos y no en otros (`athlete_injuries`,
 * `plan_warnings`…). Se distinguen con su propio código para que el modelo
 * sepa que el dato no está disponible, no que se ha equivocado preguntando.
 */
export function dbError(
  error: { code?: string; message?: string } | null | undefined,
  contexto: string,
): McpToolError {
  const code = error?.code ?? "";
  if (code === "42P01" || code === "PGRST205" || code === "42703") {
    return toolError(
      "tabla_ausente",
      `${contexto}: esa tabla o columna no existe todavía en esta base de datos.`,
      "Sigue sin ese dato; no reintentes.",
    );
  }
  return toolError("error_bd", `${contexto}: ${error?.message ?? "error desconocido"}`);
}

/* -------------------------------------------------------------------------- */
/* Paginación                                                                 */
/* -------------------------------------------------------------------------- */

/** Techo duro de filas por tool. Por encima, la respuesta no cabe siendo útil. */
export const MAX_LIMIT = 50;

/** Límite por defecto cuando el modelo no pide uno. */
export const DEFAULT_LIMIT = 20;

/** Recorta el límite pedido a `[1, MAX_LIMIT]`. `undefined` → `DEFAULT_LIMIT`. */
export function clampLimit(limit?: number | null): number {
  if (limit == null || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limit)));
}

/**
 * Metadatos de paginación que acompañan a toda lista. `truncado` es lo que de
 * verdad necesita el modelo: le dice si lo que ve es todo o solo la punta.
 */
export interface McpPage {
  limite: number;
  offset: number;
  devueltos: number;
  truncado: boolean;
}

export function pageMeta(devueltos: number, limite: number, offset = 0): McpPage {
  return { limite, offset, devueltos, truncado: devueltos >= limite };
}

/* -------------------------------------------------------------------------- */
/* Tiempo                                                                     */
/* -------------------------------------------------------------------------- */

/** Timeout por defecto de una tool de lectura (BD). */
export const READ_TIMEOUT_MS = 15_000;

/** Timeout de las tools que pueden invocar al LLM (generación de peldaños). */
export const GENERATE_TIMEOUT_MS = 90_000;

/** Error que lanza `withTimeout` al agotarse. Se traduce a `codigo: "timeout"`. */
export class McpTimeoutError extends Error {
  constructor(public readonly etiqueta: string, public readonly ms: number) {
    super(`${etiqueta}: se agotó el tiempo (${ms} ms).`);
    this.name = "McpTimeoutError";
  }
}

/**
 * Acota una promesa en el tiempo. NO cancela el trabajo de fondo (una query de
 * PostgREST no es abortable desde aquí): solo garantiza que la tool responde
 * algo legible en vez de colgarse. Lo que se pierde es la espera, no la
 * consistencia — todas las tools que usan esto son de lectura o crean una
 * propuesta idempotentemente revisable por el coach.
 */
export async function withTimeout<T>(
  promise: PromiseLike<T>,
  ms: number,
  etiqueta: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new McpTimeoutError(etiqueta, ms)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Envuelve el cuerpo de una tool: convierte CUALQUIER excepción en un error
 * tipado. Es la última red — sin ella, un `throw` dentro de un handler sale
 * como error de protocolo MCP y el modelo solo ve "internal error".
 */
export async function runTool<T>(
  etiqueta: string,
  fn: () => Promise<T>,
): Promise<T | McpToolError> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof McpTimeoutError) {
      return toolError("timeout", err.message, "Reintenta acotando más la petición.");
    }
    return toolError(
      "error_bd",
      `${etiqueta}: ${err instanceof Error ? err.message : "error desconocido"}`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Utilidades de fecha (ISO, sin dependencias)                                */
/* -------------------------------------------------------------------------- */

/** `YYYY-MM-DD` de hoy en UTC. Determinista y sin depender del ICU del runtime. */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Suma días a una fecha ISO (`YYYY-MM-DD`) y devuelve otra fecha ISO. */
export function addDaysIso(iso: string, days: number): string {
  const t = new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** ¿Cae `date` dentro de la semana que empieza en `weekStart` (7 días)? */
export function isInWeek(date: string, weekStart: string): boolean {
  return date >= weekStart && date < addDaysIso(weekStart, 7);
}
