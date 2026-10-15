/**
 * LAS SESIONES QUE VIAJAN — la forma de lo que el navegador manda al servidor
 * para guardar (`SesionAGuardar`) y cómo se parte en llamadas que quepan en el
 * límite de un server action.
 *
 * Lo llaman `pasada-en-seco.ts` (que dice QUÉ filas hay que guardar),
 * `sesiones-core.ts` (que las recibe) y la pantalla de importación (que las
 * parte y las manda en orden). Puro: sin red, sin BD, sin React.
 *
 * ## El límite
 *
 * Un server action de Next admite 1 MB de cuerpo por defecto (`next.config.ts`
 * no lo cambia). Una sesión viaja como `{ orden, crudo }` —las 45 columnas del
 * CSV como texto, ~1 KB— pero un comentario largo del atleta la hincha, así que
 * no se cuenta por filas sino por BYTES de lo que se va a serializar, con un
 * margen amplio (`LIMITE_DE_BYTES` es poco más de la mitad del tope) para lo que
 * añade el protocolo del action. `MAX_SESIONES_POR_LLAMADA` acota además el
 * tiempo de cada llamada.
 */

import type { ResultadoCarga } from "./carga-core";

/** Lo que viaja por fila desde el navegador: ver `sesiones-core.ts`. */
export interface SesionAGuardar {
  /** Su orden entre las filas del fichero con el mismo día, tipo y título (ver `construirHuella`). */
  orden: number;
  /**
   * Las columnas del CSV por nombre canónico (`COLUMNAS_TP`). Si de la fila
   * solo falta guardar lo planificado, solo viajan esas 6 (`soloLoPlanificado`).
   */
  crudo: Record<string, string>;
}

/**
 * Lo que cuenta UNA llamada de guardado (y, sumado, la pantalla por atleta).
 * Una fila puede dar una sesión hecha, un día planificado, las dos cosas o
 * ninguna (`filas.ts`).
 */
export interface CuentaDeGuardado {
  /** Sesiones hechas nuevas que se han escrito. */
  guardadas: number;
  /** Sesiones hechas que ya estaban (otra importación o un reintento): no se pisan. */
  yaEstaban: number;
  /** Filas de las que no se ha podido sacar ni una sesión hecha ni un día planificado. */
  descartadas: number;
  /** Días planificados nuevos que han entrado en el corpus. */
  planificadas: number;
  /** Días planificados que ya estaban en el corpus: no se pisan. */
  planificadasYaEstaban: number;
  /** Las temporadas del corpus (su primer día, `AAAA-MM-DD`) que han recibido días nuevos. */
  temporadas: string[];
}

export const CUENTA_VACIA: CuentaDeGuardado = {
  guardadas: 0,
  yaEstaban: 0,
  descartadas: 0,
  planificadas: 0,
  planificadasYaEstaban: 0,
  temporadas: [],
};

/**
 * Lo que contesta `guardarSesionesAction` (el tipo vive aquí, y no en el fichero
 * del action, para que `guardar-en-orden.ts` y la pantalla lo usen sin importar
 * un módulo `"use server"`).
 */
export type ResultadoGuardarAccion =
  | ({
      ok: true;
      /** Solo con `ultimo`: qué pasó con la carga de este atleta. */
      carga: ResultadoCarga | null;
      /** Si las sesiones se guardaron pero no se pudo calcular la carga: por qué. */
      errorDeCarga: string | null;
    } & CuentaDeGuardado)
  | ({ ok: false; error: string } & CuentaDeGuardado);

/** Tope de bytes de las sesiones de UNA llamada (el action admite ~1 MB). */
export const LIMITE_DE_BYTES = 600_000;

/** Tope de sesiones de UNA llamada (el servidor las inserta de 500 en 500). */
export const MAX_SESIONES_POR_LLAMADA = 400;

/** Bytes UTF-8 de un texto. */
function bytesDe(texto: string): number {
  return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(texto).length : texto.length * 3;
}

/** Lo que pesa una sesión al viajar. */
export function pesoDeUnaSesion(s: SesionAGuardar): number {
  return bytesDe(JSON.stringify(s)) + 1; // +1: la coma que la separa de la siguiente
}

/**
 * Parte las sesiones en llamadas que no pasen de `limiteDeBytes` ni de
 * `maxSesiones`, SIN reordenarlas ni perder ninguna. Una sesión que por sí sola
 * pasa el límite va sola en su llamada (el servidor decide si la admite).
 */
export function trocearSesiones(
  sesiones: readonly SesionAGuardar[],
  limiteDeBytes: number = LIMITE_DE_BYTES,
  maxSesiones: number = MAX_SESIONES_POR_LLAMADA,
): SesionAGuardar[][] {
  const out: SesionAGuardar[][] = [];
  let actual: SesionAGuardar[] = [];
  let pesoActual = 0;
  for (const s of sesiones) {
    const peso = pesoDeUnaSesion(s);
    if (actual.length > 0 && (actual.length >= maxSesiones || pesoActual + peso > limiteDeBytes)) {
      out.push(actual);
      actual = [];
      pesoActual = 0;
    }
    actual.push(s);
    pesoActual += peso;
  }
  if (actual.length > 0) out.push(actual);
  return out;
}
