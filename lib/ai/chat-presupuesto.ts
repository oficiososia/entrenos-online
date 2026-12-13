/**
 * chat-presupuesto.ts — El PRESUPUESTO de una respuesta del copiloto.
 *
 * Por qué existe este fichero
 * ---------------------------
 * El 2026-08-27 dos mensajes del chat costaron **$2,58**: el 44,3 % de los
 * $5,83 que la app ha gastado en IA en toda su vida. Los dos eran la misma
 * frase del entrenador —«añádeme una columna más larga a esta rejilla, solo
 * propónmela»— y los dos terminaron guardando un mensaje de CERO caracteres,
 * tras 25 y 46 minutos.
 *
 * La causa, MEDIDA sobre `ai_usage` (no supuesta):
 *
 * - Las dos llamadas gastaron **exactamente 128.000 tokens de salida**, que es
 *   el techo de salida del PROPIO gpt-5. No es la suma de los 8 pasos de
 *   `stepCountIs(8)`: si hubieran sido 8 pasos, la entrada —que `totalUsage`
 *   SUMA sobre todos los pasos— tendría que haber sido ~8 veces el prompt, y
 *   fue de 10.177 tokens en total, o sea UN solo paso. `stepCountIs(8)` ni
 *   llegó a entrar en juego.
 * - `streamText` no llevaba NI `maxOutputTokens`, NI `abortSignal`, NI
 *   `timeout`. Era la única llamada al modelo del repo sin guarda: el resto
 *   pasa por `generateObjectGuarded` o por su propio `*_TIMEOUT_MS`.
 * - Con la salida a $10 por millón, esos 128.000 tokens son $1,28 de los
 *   $1,29 que costó cada llamada: **el 99 % del coste es la salida**.
 *
 * Los topes de abajo son PARÁMETROS DE DOCTRINA: los recalibra el entrenador,
 * no el código. Cada uno lleva su procedencia medida al lado para que
 * recalibrarlos sea una decisión informada y no una corazonada.
 */

import { stepCountIs, type StopCondition, type ToolSet } from "ai";

/* -------------------------------------------------------------------------- */
/* Parámetros de doctrina                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Techo de salida de UN paso del copiloto.
 *
 * PROCEDENCIA (las 44 llamadas `task='chat'` de `ai_usage`, 2026-05-26 →
 * 2026-08-29):
 *
 *   mediana 414 · p90 1.168 · p95 1.875 · **máximo legítimo 1.912** · 128.000 (×2)
 *
 * Entre 1.912 y 128.000 no hay NI UNA llamada. Las dos del 27-ago no son la
 * cola de una distribución: son otra población. 4.000 es **2,1× la respuesta
 * legítima más larga de toda la historia del chat**, y corta exactamente esas
 * dos y ninguna más. Cualquier valor entre 2.000 y 32.000 corta ese mismo par
 * — el número casi no importa, lo que importa es que exista.
 *
 * OJO al recalibrarlo: `maxOutputTokens` del AI SDK es un ajuste POR PASO que
 * se le pasa tal cual al proveedor, no un tope del turno. Con `CHAT_MAX_PASOS`
 * pasos el peor caso de un turno es este número × los pasos — por eso hace
 * falta ADEMÁS `CHAT_PRESUPUESTO_SALIDA_TOKENS`.
 */
export const CHAT_MAX_TOKENS_POR_PASO = 4_000;

/**
 * Techo de salida del TURNO ENTERO, sumando todos los pasos.
 *
 * PROCEDENCIA: la respuesta legítima más larga del chat gastó 1.912 tokens de
 * salida EN TOTAL (todos sus pasos incluidos). 12.000 es 6,3× eso, y deja al
 * copiloto encadenar tres pasos completos al tope antes de parar.
 *
 * Es lo que acota el DINERO. Se comprueba ENTRE pasos, así que el peor caso
 * real es este número más lo que gaste el paso que lo cruza:
 * 12.000 + 4.000 = 16.000 tokens de salida, que a $10/M son **$0,16 por turno**
 * — contra los $1,29 que costó cada llamada del 27-ago. Un 8× menos.
 */
export const CHAT_PRESUPUESTO_SALIDA_TOKENS = 12_000;

/**
 * Presupuesto de TIEMPO de un turno del copiloto.
 *
 * PROCEDENCIA (mismas 44 llamadas, `metadata->>'duration_ms'`):
 *
 *   mediana 10,9 s · p90 113,8 s · p95 202,9 s · **máximo legítimo 206,4 s**
 *   · y luego 1.486 s y 2.766 s (las dos del 27-ago)
 *
 * Cero llamadas legítimas pasan de 240 s. Y 240 s deja 60 s de margen bajo el
 * `maxDuration = 300` que declara la ruta: así el corte lo da NUESTRO reloj
 * —con un mensaje que el entrenador puede leer— y no la plataforma matando la
 * función a mitad, que es silencio.
 */
export const CHAT_PRESUPUESTO_TIEMPO_MS = 240_000;

/**
 * Pasos (llamadas al modelo) que puede encadenar un turno.
 *
 * Estaba cableado como `stepCountIs(8)` desde la primera versión del chat
 * (2026-05-25) y se conserva tal cual: no fue la causa del gasto del 27-ago
 * —aquello fue UN paso— y bajarlo sí rompería los turnos que encadenan varias
 * tools de verdad.
 */
export const CHAT_MAX_PASOS = 8;

/* -------------------------------------------------------------------------- */
/* Núcleo puro                                                                 */
/* -------------------------------------------------------------------------- */

/** Lo mínimo que necesitamos de un paso: su uso de tokens. */
export interface PasoConUso {
  usage?: {
    inputTokens?: number | null;
    outputTokens?: number | null;
  } | null;
}

function sano(n: number | null | undefined): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Uso acumulado por los pasos YA CERRADOS de este turno.
 *
 * Suma `usage` paso a paso en vez de leer el `totalUsage` del último a
 * propósito: `totalUsage` solo existe cuando hay un paso cerrado, y esto tiene
 * que devolver ceros —no romper— con la lista vacía. Es justo el caso del
 * turno ABORTADO, que es cuando más falta hace: hasta hoy una llamada que el
 * coach cancelaba no dejaba NI UNA fila en `ai_usage`, así que su coste
 * —real, ya facturado— era invisible.
 */
export function usoAcumuladoDelTurno(steps: ReadonlyArray<PasoConUso>): {
  inputTokens: number;
  outputTokens: number;
} {
  let inputTokens = 0;
  let outputTokens = 0;
  for (const step of steps) {
    inputTokens += sano(step?.usage?.inputTokens);
    outputTokens += sano(step?.usage?.outputTokens);
  }
  return { inputTokens, outputTokens };
}

/** Tokens de salida acumulados por los pasos ya cerrados de este turno. */
export function tokensDeSalidaAcumulados(
  steps: ReadonlyArray<PasoConUso>,
): number {
  return usoAcumuladoDelTurno(steps).outputTokens;
}

/**
 * Condición de parada por PRESUPUESTO: corta el bucle de tools cuando el turno
 * ya ha gastado su cupo de salida.
 *
 * Se evalúa ENTRE pasos, así que el corte es limpio: lo ya emitido llega
 * entero al entrenador, no a medias. Por eso NO sustituye a
 * `maxOutputTokens` — un único paso desbocado (que es justo lo que pasó el
 * 27-ago) se sale de madre ANTES de que esta condición llegue a mirarse. Los
 * dos topes cubren averías distintas y se necesitan los dos.
 */
export function presupuestoDeSalidaAgotado<TOOLS extends ToolSet>(
  topeTokens: number = CHAT_PRESUPUESTO_SALIDA_TOKENS,
): StopCondition<TOOLS> {
  return ({ steps }) => tokensDeSalidaAcumulados(steps) >= topeTokens;
}

/**
 * Las condiciones de parada del copiloto: pasos O presupuesto, lo que llegue
 * antes (`stopWhen` acepta una lista y para con la primera que se cumpla).
 */
export function condicionesDeParadaDelChat<
  TOOLS extends ToolSet,
>(): Array<StopCondition<TOOLS>> {
  return [
    stepCountIs(CHAT_MAX_PASOS),
    presupuestoDeSalidaAgotado<TOOLS>(CHAT_PRESUPUESTO_SALIDA_TOKENS),
  ];
}

/* -------------------------------------------------------------------------- */
/* El corte, contado para que se lea                                           */
/* -------------------------------------------------------------------------- */

/**
 * Por qué se paró un turno. `completo` es el caso normal; los demás son cortes
 * y TODOS tienen que acabar en pantalla: un tope que produce silencio es peor
 * que no tener tope — el fallo del 27-ago fue exactamente eso, 46 minutos y
 * cero caracteres.
 */
export type MotivoDeCorte =
  | "completo"
  | "tope_de_paso"
  | "presupuesto_del_turno"
  | "tiempo"
  | "cancelado"
  | "error";

/**
 * Deduce por qué se paró el turno, a partir del `finishReason` del último paso
 * y de lo gastado.
 *
 * `finishReason === "length"` es el proveedor diciendo «me has cortado tú»:
 * ahí la respuesta SÍ está truncada a media frase y hay que avisar. `"stop"`
 * con el presupuesto agotado es nuestro corte limpio entre pasos.
 */
export function motivoDeCorte(opts: {
  finishReason?: string | null;
  tokensDeSalida: number;
  abortado?: boolean;
  agotoElTiempo?: boolean;
}): MotivoDeCorte {
  if (opts.agotoElTiempo) return "tiempo";
  if (opts.abortado) return "cancelado";
  if (opts.finishReason === "length") return "tope_de_paso";
  if (opts.finishReason === "error") return "error";
  if (opts.tokensDeSalida >= CHAT_PRESUPUESTO_SALIDA_TOKENS) {
    return "presupuesto_del_turno";
  }
  return "completo";
}

/**
 * El aviso que ve el entrenador cuando su respuesta se ha cortado.
 *
 * La pantalla le TUTEA (norma de la app). Y dice SIEMPRE qué hacer: un aviso
 * que solo constata el corte lo deja igual de parado que el silencio.
 */
export function avisoDeCorte(
  motivo: MotivoDeCorte,
  /**
   * Lo que ya se le dijo del fallo, traducido (`registrarError(...).mensaje`).
   * Si se conoce, el aviso de `error` es ESE — «la IA se ha quedado sin
   * saldo» — y no el genérico «error del modelo», que no dice qué hacer.
   */
  mensajeDelError?: string | null,
): string | null {
  switch (motivo) {
    case "completo":
      return null;
    case "tope_de_paso":
      return (
        "He cortado aquí: esta respuesta se estaba yendo muy por encima de lo " +
        "que ocupa una respuesta normal y la he parado para no dispararte el " +
        "gasto. Pídemelo por partes (una columna, un nivel) y te lo doy entero."
      );
    case "presupuesto_del_turno":
      return (
        "He parado aquí: este turno ya ha encadenado todo lo que tenía " +
        "presupuestado. Lo que ves está completo hasta este punto — dime que " +
        "siga y continúo desde donde lo he dejado."
      );
    case "tiempo":
      return (
        "He parado por tiempo: esto llevaba más de " +
        `${Math.round(CHAT_PRESUPUESTO_TIEMPO_MS / 1000)} segundos y lo he ` +
        "cortado antes de que se cayera solo. Prueba a pedírmelo más acotado."
      );
    case "cancelado":
      return "Has parado la respuesta. Lo que había llegado se queda aquí.";
    case "error":
      return (
        mensajeDelError?.trim() ||
        "Se ha cortado por un error del modelo. Lo que ves está incompleto: " +
          "vuelve a pedírmelo."
      );
  }
}

/**
 * Lo que se GUARDA como contenido del mensaje del asistente.
 *
 * Regla dura, y es la lección del 27-ago: **nunca se guarda un mensaje de cero
 * caracteres**. Si el modelo no dejó texto, se guarda el aviso; y si tampoco
 * hay aviso (turno que solo ejecutó tools y terminó bien), se guarda una línea
 * que al menos dice qué pasó. El historial no puede tener huecos mudos.
 */
export function contenidoAGuardar(
  texto: string,
  motivo: MotivoDeCorte,
  mensajeDelError?: string | null,
): string {
  // El aviso ya viaja EN VIVO como parte de texto del turno (ver
  // `app/api/chat/route.ts`), así que llega aquí dentro de `texto`. Se quita
  // antes de volver a ponerlo: si no, se guardaba DOS veces — los tres
  // «Se ha cortado por un error del modelo» de la biblioteca (21-sep) están
  // duplicados en la base por esto.
  const avisoEnVivo = avisoDeCorte(motivo);
  const limpio = (avisoEnVivo ? texto.split(avisoEnVivo).join("") : texto).trim();
  const aviso = avisoDeCorte(motivo, mensajeDelError);
  if (limpio.length > 0) return aviso ? `${limpio}\n\n${aviso}` : limpio;
  if (aviso) return aviso;
  return "(He trabajado con las herramientas y no he añadido texto.)";
}

/* -------------------------------------------------------------------------- */
/* La ENTRADA del turno: el historial que manda el cliente (auditoría 13-dic, M2) */
/* -------------------------------------------------------------------------- */

/**
 * `app/api/chat/route.ts` mandaba al modelo TODO el array `messages` que enviaba
 * el cliente, sin tope: un cliente podía inflar la entrada (y el coste) a su
 * antojo. Ahora el historial se recorta a los ÚLTIMOS mensajes que caben en
 * estos dos topes, siempre con el último entero.
 *
 * PROCEDENCIA: un hilo largo del copiloto ronda las 20-30 vueltas; 60 mensajes
 * (30 idas y vueltas) lo cubren con holgura. 200.000 caracteres ≈ 50.000
 * tokens: muy por encima de cualquier conversación real y muy por debajo de la
 * ventana del modelo. Parámetros, como los de arriba: se recalibran aquí.
 */
export const CHAT_HISTORIAL_MAX_MENSAJES = 60;
export const CHAT_HISTORIAL_MAX_CARACTERES = 200_000;
/** Un mensaje suelto no puede pasar de esto: se rechaza el turno (413). */
export const CHAT_MENSAJE_MAX_CARACTERES = 50_000;

function tamanoDelMensaje(m: unknown): number {
  try {
    return JSON.stringify(m)?.length ?? 0;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export type HistorialRecortado<M> =
  | { ok: true; mensajes: M[]; descartados: number }
  | { ok: false; motivo: "vacio" | "mensaje_demasiado_grande" };

/**
 * Los últimos mensajes que caben en los topes, en su orden. El último (el que
 * acaba de escribir el entrenador) va siempre; si él solo no cabe, el turno se
 * rechaza. Puro.
 */
export function recortarHistorial<M>(
  mensajes: ReadonlyArray<M>,
  topes: { maxMensajes?: number; maxCaracteres?: number; maxPorMensaje?: number } = {},
): HistorialRecortado<M> {
  const maxMensajes = topes.maxMensajes ?? CHAT_HISTORIAL_MAX_MENSAJES;
  const maxCaracteres = topes.maxCaracteres ?? CHAT_HISTORIAL_MAX_CARACTERES;
  const maxPorMensaje = topes.maxPorMensaje ?? CHAT_MENSAJE_MAX_CARACTERES;
  if (mensajes.length === 0) return { ok: false, motivo: "vacio" };

  const ultimo = mensajes[mensajes.length - 1];
  const tamUltimo = tamanoDelMensaje(ultimo);
  if (tamUltimo > maxPorMensaje || tamUltimo > maxCaracteres) {
    return { ok: false, motivo: "mensaje_demasiado_grande" };
  }

  const guardados: M[] = [ultimo];
  let total = tamUltimo;
  for (let i = mensajes.length - 2; i >= 0 && guardados.length < maxMensajes; i--) {
    const tam = tamanoDelMensaje(mensajes[i]);
    if (tam > maxPorMensaje || total + tam > maxCaracteres) break;
    guardados.push(mensajes[i]);
    total += tam;
  }
  guardados.reverse();
  return { ok: true, mensajes: guardados, descartados: mensajes.length - guardados.length };
}
