/**
 * cierre-del-turno.ts — CÓMO TERMINA UN TURNO EN PANTALLA.
 *
 * Por qué existe este fichero
 * ---------------------------
 * El 2026-08-27 el coach vio esto dos veces: «Swim Pro está pensando…», luego
 * el chip «Ejecutando <tool>…» con el contador subiendo (12s, 2'05"…), **y ahí
 * se quedó para siempre**. Las dos llamadas costaron $2,58 — el 44,3 % de lo
 * que la app ha gastado en IA en toda su vida — y las dos guardaron un mensaje
 * de CERO caracteres.
 *
 * La causa, en el cliente: `chat-thread.tsx` consume el stream con un
 * `for await`, y cuando ese bucle **termina** —porque el servidor cerró, o
 * porque el coach pulsó «Detener», o por un error de red— **nada reconciliaba
 * las partes que se habían quedado a medias**. Una tool en `input-available`
 * que nunca recibe su `tool-output-available` se queda en ese estado, y
 * `renderToolPart` pinta un spinner para CUALQUIER estado que no sea
 * `output-available` ni `output-error`. El spinner no era un bug de pintado:
 * era el estado real de la parte, que nadie cerraba nunca.
 *
 * Tres reglas, y las tres salen de ese día:
 *
 *  1. **Un stream que cierra CIERRA sus partes.** Al acabar el turno ninguna
 *     parte puede seguir «viva»: o tiene respuesta, o tiene error, o dice que
 *     se cortó. Un spinner eterno es mentira — informa de un trabajo en marcha
 *     que ya no existe.
 *  2. **«Detener» deja marca.** Hoy el coach pulsaba y no pasaba nada visible:
 *     ni en pantalla ni en lo guardado, y no podía distinguir «lo paré yo» de
 *     «se colgó». Son dos cosas distintas y se leen distinto.
 *  3. **Nunca una burbuja vacía.** Es la versión de cliente de la regla dura
 *     del servidor (`contenidoAGuardar`, `lib/ai/chat-presupuesto.ts`): si el
 *     turno no dejó nada que leer, se escribe qué pasó.
 *
 * Este módulo es PURO a propósito: decide estados y textos sin tocar React, y
 * así el caso que lo motivó —un stream que se corta a media tool— se prueba
 * con dobles, sin gastar ni una llamada al modelo.
 *
 * OJO al tocar los textos: la pantalla TUTEA al entrenador (norma de la app),
 * y el de «cancelado» está copiado palabra por palabra de `avisoDeCorte()` en
 * `lib/ai/chat-presupuesto.ts` para que el coach lea lo mismo venga el aviso
 * del servidor o lo ponga el cliente. No se importa de allí porque ese módulo
 * arrastra el paquete `ai` al bundle del cliente.
 */

/* -------------------------------------------------------------------------- */
/* Modelo                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Por qué se acabó el turno EN EL CLIENTE. No es lo mismo que el `motivo` del
 * servidor (`MotivoDeCorte`): aquí solo sabemos lo que se ve desde este lado
 * del stream.
 *
 *  - `cortado`  → el stream cerró sin que llegara la respuesta. Incluye el
 *                 caso caro: la función del servidor muerta por `maxDuration`,
 *                 que en producción no deja NI UNA fila en `ai_usage`.
 *  - `cancelado`→ el coach pulsó «Detener». Lo sabemos aquí y solo aquí: el
 *                 fetch está abortado, así que el servidor ya no puede
 *                 contarnos nada.
 *  - `error`    → el fetch o el parseo reventaron.
 */
export type MotivoDeCierre = "cortado" | "cancelado" | "error";

/**
 * Los dos estados TERMINALES que le faltaban a una tool. Antes solo existían
 * `output-available` y `output-error`, y todo lo demás era «sigue corriendo».
 */
export type EstadoDeCierreDeTool = "sin-respuesta" | "cancelada";

/** Estados en los que una tool está —o dice estar— trabajando todavía. */
const ESTADOS_VIVOS = new Set(["input-streaming", "input-available"]);

/**
 * ¿Esta parte sigue anunciando trabajo en marcha?
 *
 * Es la pregunta que nadie hacía al cerrar el stream. Sirve para las tools y
 * también para el texto a medio llegar (`state: "streaming"`).
 */
export function estaViva(state: string | undefined): boolean {
  return state === "streaming" || (state !== undefined && ESTADOS_VIVOS.has(state));
}

/** A qué estado terminal pasa una tool que se quedó viva, según el motivo. */
export function estadoDeCierreDeTool(
  motivo: MotivoDeCierre,
): EstadoDeCierreDeTool {
  return motivo === "cancelado" ? "cancelada" : "sin-respuesta";
}

/* -------------------------------------------------------------------------- */
/* Lo que se lee en pantalla                                                   */
/* -------------------------------------------------------------------------- */

/**
 * La coletilla del chip de una tool que no llegó a terminar.
 *
 * Va DENTRO del chip, no en un toast: el toast se lo pierde quien no está
 * mirando, y el chip se queda en el hilo junto a la tool que se cortó — que es
 * donde el coach vuelve a mirar mañana.
 */
export function coletillaDeToolCortada(estado: EstadoDeCierreDeTool): string {
  return estado === "cancelada" ? "la paraste tú" : "se cortó sin respuesta";
}

/**
 * El aviso que se añade al mensaje cuando el turno no terminó entero.
 *
 * `habiaAlgoQueLeer` cambia el texto a propósito: si ya llegó media respuesta,
 * el aviso solo tiene que explicar por qué se para ahí; si no llegó nada, el
 * aviso ES el mensaje — y esa es justo la burbuja de cero caracteres del
 * 27-ago, que en pantalla era un hueco mudo.
 */
export function avisoDeCierre(
  motivo: MotivoDeCierre,
  opts: { habiaAlgoQueLeer: boolean },
): string {
  switch (motivo) {
    case "cancelado":
      // Palabra por palabra el mismo texto que emite el servidor.
      return "Has parado la respuesta. Lo que había llegado se queda aquí.";
    case "error":
      return opts.habiaAlgoQueLeer
        ? "Se ha cortado por un error. Lo que ves está incompleto: vuelve a pedírmelo."
        : "No he podido responderte: se ha cortado por un error. Vuelve a pedírmelo.";
    case "cortado":
      return opts.habiaAlgoQueLeer
        ? "Se ha cortado antes de terminar. Lo que ves está incompleto: dime que siga y continúo."
        : "Se ha cortado antes de que llegara nada. No te he respondido: vuelve a pedírmelo.";
  }
}

/* -------------------------------------------------------------------------- */
/* La reconciliación                                                           */
/* -------------------------------------------------------------------------- */

/**
 * La forma MÍNIMA de una parte que este módulo necesita conocer.
 *
 * Deliberadamente estructural y no el `MessagePart` de
 * `components/chat/chat-message.tsx`: `lib/` no depende de `components/`, y
 * además ese fichero es `"use client"` y arrastra medio catálogo de tarjetas.
 */
export interface ParteCerrable {
  type: string;
  state?: string;
  text?: string;
}

/** ¿Queda algo legible en estas partes? Texto con contenido o una tool resuelta. */
export function hayAlgoQueLeer(partes: readonly ParteCerrable[]): boolean {
  return partes.some((p) => {
    if (p.type === "text") return (p.text ?? "").trim().length > 0;
    if (p.type === "tool") return p.state === "output-available";
    return false;
  });
}

/**
 * ¿Se cortó este turno? Se responde MIRANDO LAS PARTES, no esperando un evento.
 *
 * El stream del AI SDK emite `finish` al final, y la tentación es fiarse de su
 * ausencia. No lo hacemos: si ese evento no llegara en algún camino legítimo,
 * TODOS los turnos sanos saldrían con un aviso de corte — una regresión mucho
 * peor que el defecto que arreglamos, y con la IA sin crédito no se puede
 * comprobar contra el modelo de verdad. Las tres señales de abajo son de
 * estado y ninguna puede darse en un turno que terminó bien:
 *
 *  1. una TOOL sigue viva → nadie le va a mandar ya su salida;
 *  2. un TEXTO sigue en `streaming` → nunca llegó su `text-end`, está a media
 *     frase;
 *  3. no hay NADA que leer → la burbuja de cero caracteres del 27-ago.
 */
export function motivoAlCerrarElStream(
  partes: readonly ParteCerrable[],
): MotivoDeCierre | null {
  const algoVivo = partes.some((p) => estaViva(p.state));
  if (algoVivo) return "cortado";
  if (!hayAlgoQueLeer(partes)) return "cortado";
  return null;
}

/**
 * Cierra las partes vivas de un mensaje y dice qué aviso hay que añadir.
 *
 * Devuelve los ESTADOS nuevos por índice en vez de mutar las partes: así el
 * módulo no necesita conocer el tipo real de una parte (que lleva `output`,
 * `input`, tarjetas…) y quien llama aplica el cambio con su propio tipo.
 *
 * `aviso` es `null` cuando el turno terminó entero — el caso normal, que no
 * tiene que ensuciar la pantalla con nada.
 */
export function cerrarTurno(
  partes: readonly ParteCerrable[],
  motivo: MotivoDeCierre | null,
): { estadosNuevos: Map<number, string>; aviso: string | null } {
  const estadosNuevos = new Map<number, string>();

  // Turno completo: solo hay que apagar el `streaming` del texto, que es
  // cosmético, y no se avisa de nada.
  const estadoDeTool = motivo ? estadoDeCierreDeTool(motivo) : null;

  partes.forEach((parte, i) => {
    if (!estaViva(parte.state)) return;
    if (parte.type === "text") {
      estadosNuevos.set(i, "done");
      return;
    }
    if (parte.type === "tool" && estadoDeTool) {
      estadosNuevos.set(i, estadoDeTool);
    }
  });

  if (motivo === null) return { estadosNuevos, aviso: null };

  return {
    estadosNuevos,
    aviso: avisoDeCierre(motivo, { habiaAlgoQueLeer: hayAlgoQueLeer(partes) }),
  };
}

/**
 * Un turno guardado NO puede tener una tool corriendo.
 *
 * Al rehidratar el historial (`hydrateInitialMessages`) una tool que se quedó
 * en `input-available` volvía a pintar el spinner —con el contador empezando
 * otra vez desde cero—, y esa tool terminó hace días: nadie le va a mandar ya
 * su `tool-output-available`. El chip eterno SOBREVIVÍA a recargar la página.
 */
export function estadoAlRehidratar(estadoGuardado: string | undefined): string {
  if (estadoGuardado === undefined) return "output-available";
  if (estaViva(estadoGuardado)) return "sin-respuesta";
  return estadoGuardado;
}
