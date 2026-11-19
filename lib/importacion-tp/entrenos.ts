/**
 * LO QUE VIAJA DE LOS FICHEROS DE ENTRENO Y EN QUÉ ORDEN — la cuenta que
 * devuelve el servidor al guardar su potencia, cómo se parten en llamadas y el
 * recorrido atleta a atleta, con parada y reanudación.
 *
 * Lo llaman la pantalla de importación (después de guardar las sesiones del
 * CSV: la potencia se casa con sesiones YA guardadas) y, para la cuenta,
 * `entrenos-core.ts` y la acción. Puro salvo por la función que se le pasa:
 * aquí no se importa ningún módulo de servidor.
 *
 * ## Reglas (las de `guardar-en-orden.ts`, con menos que contar)
 *
 *   · Una llamada a la vez, atleta por atleta y trozo por trozo.
 *   · Los trozos van por DÍAS ENTEROS (`trocearEntrenos`): el casado es por
 *     día, y un día partido entre dos llamadas podría casar distinto.
 *   · Si una llamada falla, PARA y dice cuál. Se puede REANUDAR desde ahí:
 *     reintentar no duplica (lo ya guardado cuenta como «ya estaba»), y la
 *     cuenta del trozo que falló no se suma hasta que se reintenta.
 */

import type { EntrenoAEnviar } from "./pasada-entrenos";
import type { DetalleReconstruido } from "@/lib/actividades/detalle-reconstruido";
import type { TrazaDelFichero } from "./fichero-de-entreno";

/** Cuánto se ha guardado (y si falla, lo que SÍ llegó a escribirse: se puede deshacer). */
export interface CuentaDeEntrenos {
  /** Ficheros que casan con una sesión. */
  casan: number;
  /** MMP guardadas ahora. */
  guardadas: number;
  /** Sesiones que ya tenían su MMP y no necesitaban nada del fichero (lo mismo): no se escriben. */
  yaEstaban: number;
  /** Sesiones que ya tenían su fila y a las que el fichero les COMPLETÓ o CORRIGIÓ algo (NP, ritmo o MMP). */
  completadas: number;
  /** Casan, pero el fichero no trae potencia: nada que guardar. */
  sinPotencia: number;
  /** No casan con ninguna sesión guardada. */
  sinCasar: number;
}

export const CUENTA_DE_ENTRENOS_VACIA: CuentaDeEntrenos = { casan: 0, guardadas: 0, yaEstaban: 0, completadas: 0, sinPotencia: 0, sinCasar: 0 };

export type ResultadoGuardarEntrenos = ({ ok: true } & CuentaDeEntrenos) | ({ ok: false; error: string } & CuentaDeEntrenos);

/** Ficheros por llamada (cada uno, ~150 bytes: 2.000 son ~300 KB, lejos del MB de un server action). */
export const ENTRENOS_POR_LLAMADA = 2000;

/**
 * Ficheros por llamada del DETALLE (mapa, parciales…; `detalles-core.ts`), por
 * días enteros: cada detalle son unos KB y el cuerpo de una server action, 1 MB.
 */
export const DETALLES_POR_LLAMADA = 20;

/** Un fichero tal como viaja para el detalle: lo que casa con su sesión y su detalle (o `null`). */
export interface EntrenoConDetalle {
  dia: string;
  deporte: string | null;
  duracionS: number | null;
  detalle: DetalleReconstruido | null;
}

/**
 * Lo que pesa, como mucho, una llamada con los RECORRIDOS (las trazas
 * resumidas; `trazas-core.ts`): una traza son ~11 KB de media y hasta ~46
 * (medido sobre los ZIP reales, `REIMPORTAR-FIT-TP.md` §6) y el cuerpo de una
 * server action, 1 MB. Por BYTES y no por número: 20 de las grandes no caben.
 */
export const BYTES_DE_TRAZAS_POR_LLAMADA = 400_000;

/** Un fichero tal como viaja para su recorrido: lo que casa con su sesión, su comienzo y su traza (o `null`). */
export interface EntrenoConTraza {
  dia: string;
  deporte: string | null;
  duracionS: number | null;
  /** Su comienzo (ms desde 1970): tiene que ser el del detalle guardado de la sesión con que case. */
  inicioMs: number;
  traza: TrazaDelFichero | null;
}

/** Lo que el servidor cuenta al guardar los recorridos de una llamada. */
export interface CuentaDeTrazas {
  /** Recorridos guardados ahora. */
  guardadas: number;
  /** Sesiones que ya tenían el suyo: no se pisa. */
  yaEstaban: number;
  /** Casan con una sesión cuyo detalle guardado no es de este fichero (otra hora, o sin detalle): no se escriben. */
  sinSuHora: number;
  /** Pasos por segmentos que han salido de los recorridos nuevos. */
  pasos: number;
}

export const CUENTA_DE_TRAZAS_VACIA: CuentaDeTrazas = { guardadas: 0, yaEstaban: 0, sinSuHora: 0, pasos: 0 };

export type ResultadoGuardarTrazas =
  /** `sinColumna`: la migración 20261119120000 no está aplicada y no se ha escrito ninguno. */
  | ({ ok: true; sinColumna: boolean } & CuentaDeTrazas)
  | { ok: false; error: string };

/**
 * Los entrenos en llamadas que no pasan de `maxBytes` (lo que diga `pesoDe` de
 * cada uno), por días ENTEROS y en orden de día. Un día que por sí solo pasa
 * va solo.
 */
export function trocearPorBytes<T extends { dia: string }>(entrenos: readonly T[], pesoDe: (e: T) => number, maxBytes = BYTES_DE_TRAZAS_POR_LLAMADA): T[][] {
  const porDia = new Map<string, T[]>();
  for (const e of [...entrenos].sort((a, b) => a.dia.localeCompare(b.dia))) porDia.set(e.dia, [...(porDia.get(e.dia) ?? []), e]);
  const llamadas: T[][] = [];
  let actual: T[] = [];
  let peso = 0;
  for (const del of porDia.values()) {
    const suPeso = del.reduce((s, e) => s + pesoDe(e), 0);
    if (actual.length > 0 && peso + suPeso > maxBytes) {
      llamadas.push(actual);
      actual = [];
      peso = 0;
    }
    actual.push(...del);
    peso += suPeso;
  }
  if (actual.length > 0) llamadas.push(actual);
  return llamadas;
}

/** Lo que pesa un fichero en la llamada de los recorridos (su traza en JSON y un poco de lo demás). */
export const pesoDeLaTraza = (e: EntrenoConTraza): number => 120 + (e.traza ? JSON.stringify(e.traza).length : 0);

/** Los entrenos en llamadas de como mucho `max`, por días ENTEROS y en orden de día. */
export function trocearEntrenos<T extends Pick<EntrenoAEnviar, "dia">>(entrenos: readonly T[], max = ENTRENOS_POR_LLAMADA): T[][] {
  const porDia = new Map<string, T[]>();
  for (const e of [...entrenos].sort((a, b) => a.dia.localeCompare(b.dia))) porDia.set(e.dia, [...(porDia.get(e.dia) ?? []), e]);
  const llamadas: T[][] = [];
  let actual: T[] = [];
  for (const del of porDia.values()) {
    if (actual.length > 0 && actual.length + del.length > max) {
      llamadas.push(actual);
      actual = [];
    }
    actual.push(...del);
  }
  if (actual.length > 0) llamadas.push(actual);
  return llamadas;
}

export interface TrabajoDeEntrenos {
  atletaId: string;
  nombre: string;
  llamadas: EntrenoAEnviar[][];
}

export interface EntrenosDeAtletaGuardados extends CuentaDeEntrenos {
  atletaId: string;
  nombre: string;
  /** Llegaron todas sus llamadas. */
  completo: boolean;
}

export interface ParadaDeEntrenos {
  error: string;
  /** Posición para reanudar: el atleta y la llamada que fallaron. */
  atleta: number;
  llamada: number;
  /** «Se paró con Ana Muestra (trozo 1 de 2): …» */
  mensaje: string;
}

export type GuardarEntrenos = (importacionId: string, atletaId: string, entrenos: EntrenoAEnviar[]) => Promise<ResultadoGuardarEntrenos>;

export interface SalidaDeEntrenos {
  porAtleta: EntrenosDeAtletaGuardados[];
  parada: ParadaDeEntrenos | null;
}

export const entrenosVaciosDe = (t: TrabajoDeEntrenos): EntrenosDeAtletaGuardados => ({
  atletaId: t.atletaId,
  nombre: t.nombre,
  ...CUENTA_DE_ENTRENOS_VACIA,
  completo: false,
});

export async function guardarEntrenosEnOrden(
  importacionId: string,
  trabajos: readonly TrabajoDeEntrenos[],
  guardar: GuardarEntrenos,
  opciones: {
    reanudar?: { porAtleta: readonly EntrenosDeAtletaGuardados[]; atleta: number; llamada: number };
    alProgresar?: (porAtleta: readonly EntrenosDeAtletaGuardados[]) => void;
  } = {},
): Promise<SalidaDeEntrenos> {
  const porAtleta = opciones.reanudar ? opciones.reanudar.porAtleta.map((r) => ({ ...r })) : trabajos.map(entrenosVaciosDe);
  const inicioAtleta = opciones.reanudar?.atleta ?? 0;
  const inicioLlamada = opciones.reanudar?.llamada ?? 0;

  for (let i = inicioAtleta; i < trabajos.length; i++) {
    const t = trabajos[i];
    const r0 = porAtleta[i];
    for (let j = i === inicioAtleta ? inicioLlamada : 0; j < t.llamadas.length; j++) {
      opciones.alProgresar?.(porAtleta.map((x) => ({ ...x })));
      let r: ResultadoGuardarEntrenos;
      try {
        r = await guardar(importacionId, t.atletaId, t.llamadas[j]);
      } catch (err) {
        r = {
          ok: false,
          error: `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}). Al reintentar, lo que ya esté guardado cuenta como «ya estaba».`,
          ...CUENTA_DE_ENTRENOS_VACIA,
        };
      }
      if (!r.ok) {
        return {
          porAtleta,
          parada: {
            error: r.error,
            atleta: i,
            llamada: j,
            mensaje: `Se paró con ${t.nombre} (trozo ${j + 1} de ${t.llamadas.length}): ${r.error}`,
          },
        };
      }
      r0.casan += r.casan;
      r0.guardadas += r.guardadas;
      r0.yaEstaban += r.yaEstaban;
      r0.completadas += r.completadas;
      r0.sinPotencia += r.sinPotencia;
      r0.sinCasar += r.sinCasar;
      if (j === t.llamadas.length - 1) r0.completo = true;
    }
  }
  return { porAtleta, parada: null };
}
