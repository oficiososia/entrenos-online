/**
 * CLAUDE CON EL SDK OFICIAL (`@anthropic-ai/sdk`), para las tareas que no van
 * por el AI SDK: hoy, «Preparar carrera» (la prosa del informe, el chat de
 * Nexo y los textos de la guía en PDF). NACE AQUÍ y se copia idéntico a Nexo
 * (`entrenos-atleta/lib/ai/claude.ts`, `npm run espejo:check` del atleta).
 *
 *   · `clienteDeClaude()`: `new Anthropic()` SIN argumentos, que lee
 *     `ANTHROPIC_API_KEY`; sin esa variable, `null` y quien llama hace lo de
 *     siempre sin IA (el informe por reglas, el chat «aún no disponible»).
 *     Se mira la variable a propósito: el SDK también sabría leer un perfil de
 *     `ant auth login` del disco, y en producción no se quiere eso.
 *   · `tokensDeClaude()`: los tokens de una respuesta como los cuentan las
 *     tablas de precios del proyecto (la entrada INCLUYE lo leído de caché).
 *   · `nombreDeClaude()`: `anthropic/<el modelo que contestó>`, la clave de
 *     esas tablas y lo que se apunta en el informe y en `ai_usage`.
 *   · `porQueFallo()`: el motivo de un error con las clases tipadas del SDK,
 *     solo la clase y el código (G-01: nunca el texto de nadie).
 *
 * Sin `import "server-only"` a propósito: lo importa también un script local
 * (`scripts/guia-carrera/generar.ts`, con tsx). La clave no sale al navegador
 * igualmente: no es `NEXT_PUBLIC_`.
 *
 * `store: false` (lo que se mandaba a OpenAI) NO existe en la API de
 * Anthropic: lo que guarda Anthropic de cada llamada lo dicen su política de
 * retención y el contrato (CHECKLIST de Preparar carrera, DU-14 y J-09).
 */

import Anthropic from "@anthropic-ai/sdk";

/** El cliente con la clave del entorno, o `null` sin `ANTHROPIC_API_KEY`. */
export function clienteDeClaude(): Anthropic | null {
  return process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
}

export interface TokensDeClaude {
  /** Toda la entrada: la cobrada a precio normal, la escrita en caché y la leída de caché. */
  entrada: number;
  salida: number;
  /** La parte de la entrada servida de caché (más barata). */
  cache: number;
}

/**
 * `usage` de Anthropic → tokens de las tablas de precios. En Anthropic,
 * `input_tokens` NO lleva lo de caché (va aparte, en `cache_read_input_tokens`
 * y `cache_creation_input_tokens`); las tablas del proyecto esperan la entrada
 * entera y restan la caché. `output_tokens` ya incluye el pensamiento.
 */
export function tokensDeClaude(uso: Anthropic.Usage): TokensDeClaude {
  const cache = uso.cache_read_input_tokens ?? 0;
  return { entrada: uso.input_tokens + (uso.cache_creation_input_tokens ?? 0) + cache, salida: uso.output_tokens, cache };
}

/** La clave con que se apunta y se cobra: el modelo QUE CONTESTÓ, no el pedido. */
export function nombreDeClaude(mensaje: Pick<Anthropic.Message, "model">): string {
  return `anthropic/${mensaje.model}`;
}

/** Por qué falló una llamada, con las clases del SDK (de la más concreta a la más general). */
export function porQueFallo(e: unknown): string {
  if (e instanceof Anthropic.APIUserAbortError) return "cortada por el tiempo máximo";
  if (e instanceof Anthropic.APIConnectionTimeoutError) return "tiempo agotado";
  if (e instanceof Anthropic.APIConnectionError) return "sin conexión";
  if (e instanceof Anthropic.AuthenticationError) return "401 clave no válida";
  if (e instanceof Anthropic.PermissionDeniedError) return "403 sin permiso";
  if (e instanceof Anthropic.BadRequestError) return "400 petición no válida";
  if (e instanceof Anthropic.RateLimitError) return "429 límite de uso";
  if (e instanceof Anthropic.APIError) return `${e.status ?? "?"} ${e.name}`;
  return e instanceof Error ? e.name : "error";
}
