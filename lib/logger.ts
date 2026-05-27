import "server-only";

/**
 * Logger estructurado one-line JSON. Pensado para leerse desde Vercel runtime
 * logs (que parsean stdout JSON automáticamente). NO loguear PII (texto de
 * chat, contenido de transcripciones, etc.) — solo metadatos.
 */

export type LogLevel = "info" | "warn" | "error";

export interface LogPayload {
  /** Identificador del evento (ej. "chat.request.start"). */
  event: string;
  /** Nivel del log. Default: info. */
  level?: LogLevel;
  /** UUID del usuario (si aplica). */
  user_id?: string | null;
  /** UUID de la conversación (si aplica). */
  conv_id?: string | null;
  /** Duración de la operación en ms (si aplica). */
  duration_ms?: number;
  /** Resultado de la operación: ok | error | otro. */
  status?: string;
  /** Nombre de la tool ejecutada (si aplica). */
  tool_name?: string;
  /** Campos libres adicionales — evita PII. */
  [key: string]: unknown;
}

export function logEvent(payload: LogPayload): void {
  const { level = "info", ...rest } = payload;
  const record = {
    level,
    ts: new Date().toISOString(),
    ...rest,
  };
  const line = JSON.stringify(record);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}
