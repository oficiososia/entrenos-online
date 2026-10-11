/**
 * `registrarError` y `mensajeYRegistro`: traducen un fallo para el entrenador y
 * dejan el detalle en el log del servidor (la traducción pura está en
 * `lib/errores.ts`).
 *
 * Lo llaman `lib/ai/swim-tools.ts`, `app/api/chat/route.ts` y
 * `app/api/ai/suggest-methodology/route.ts`.
 */
import "server-only";

import { logEvent } from "@/lib/logger";
import { describirParaElCoach, type ErrorParaElCoach } from "@/lib/errores";

/**
 * errores-registro.ts — el lado SERVIDOR de la puerta única: traduce Y anota.
 *
 * Vive separado de `lib/errores.ts` por una razón concreta, no por gusto:
 * `lib/logger.ts` lleva `import "server-only"`, y la puerta la tienen que poder
 * llamar también los componentes de cliente (los `toast.error`, los globos del
 * chat). Si la traducción importara el logger, el bundle del navegador
 * reventaría. Así que la traducción es pura y el registro se apila encima.
 *
 * ── La regla que gobierna este fichero ────────────────────────────────────
 *
 * **Un error que no se ve es peor que un error feo.** De las cuatro averías
 * que esta app se ha comido este mes —«Listo: 116» con 30 escrituras que no
 * ocurrieron, 29 turnos de chat sin una letra, el registro de gasto tragándose
 * sus fallos con un `console.warn` durante 13 días, y seis contadores que
 * mentían— **ninguna era fea en pantalla: las cuatro eran invisibles.**
 *
 * De ahí que esta función haga las dos cosas a la vez y no se pueda hacer una
 * sin la otra: quien traduce, anota. Un `catch` que llame a
 * `mensajeParaElCoach` a secas se queda sin registro, y ése es justo el camino
 * por el que un fallo se vuelve invisible.
 */

/**
 * Traduce el fallo para el entrenador Y deja el detalle crudo en el registro.
 * Devuelve lo mismo que `describirParaElCoach`, así que se usa igual.
 *
 * `evento` es el identificador que va al log (`"biblioteca.guardar_celda"`),
 * con el mismo criterio que el resto de `logEvent`: dominio en minúsculas,
 * punto, acción. Es lo que se busca en los logs de Vercel cuando el entrenador
 * dice «me ha dado error esta mañana».
 */
export function registrarError(
  evento: string,
  error: unknown,
  opts: {
    /** Lo que el entrenador estaba haciendo, en su idioma. Va al mensaje. */
    queIntentaba?: string;
    /** Usuario al que le pasó, si se conoce. */
    userId?: string | null;
    /** Campos extra para el log (ids, tabla, tool…). Nunca PII. */
    contexto?: Record<string, unknown>;
  } = {},
): ErrorParaElCoach {
  const descrito = describirParaElCoach(error, opts.queIntentaba);

  logEvent({
    event: evento,
    // Siempre `error`: si hemos llegado aquí, algo que el entrenador pidió no
    // ha ocurrido. Un `warn` es lo que hizo invisible el registro de gasto
    // durante 13 días.
    level: "error",
    status: "error",
    user_id: opts.userId ?? null,
    familia: descrito.familia,
    quien: descrito.quien,
    // El SQLSTATE, el cuerpo de OpenAI y el mensaje original en inglés: aquí,
    // no en su cara.
    detalle: descrito.detalleTecnico,
    ...(opts.contexto ?? {}),
  });

  return descrito;
}

/**
 * Atajo para los call sites que solo devuelven la frase
 * (`return { ok: false, error: … }`). Registra igual: no hay forma de usar
 * esta puerta y quedarse sin registro.
 */
export function mensajeYRegistro(
  evento: string,
  error: unknown,
  opts: Parameters<typeof registrarError>[2] = {},
): string {
  return registrarError(evento, error, opts).mensaje;
}
