/**
 * GUARDAR EN ORDEN — recorre los trozos de filas (sesiones hechas y días
 * planificados) de cada atleta, uno tras otro, llamando a `guardarSesionesAction` (inyectada: aquí no se importa
 * ningún módulo de servidor), con el progreso a la vista y SIN seguir si una
 * llamada falla.
 *
 * Lo llama la pantalla de importación, después de que `aplicarImportacionAction`
 * haya apuntado la importación. Puro salvo por la función que se le pasa.
 *
 * ## Reglas
 *
 *   · Una llamada a la vez y en orden: atleta por atleta, trozo por trozo. El
 *     ÚLTIMO trozo de cada atleta lleva `ultimo = true` y es el que calcula su
 *     carga (el TSS de las que van solas).
 *   · Si una llamada falla (el servidor dice que no, o la red se cae) PARA y
 *     dice cuál: atleta, trozo y motivo. No sigue con los demás atletas: lo
 *     escrito queda sellado y se puede deshacer.
 *   · Se puede REANUDAR desde el trozo que falló (`reanudar`). Reintentar no
 *     duplica nada: el servidor reconoce por la huella lo que ya guardó, y esas
 *     filas salen como «ya estaban». Los contadores del trozo que falló no se
 *     suman (se contarán al reintentar), para que ninguna sesión cuente dos
 *     veces.
 *   · Las temporadas del corpus de cada atleta se UNEN entre trozos (dos
 *     trozos de la misma temporada son una temporada).
 *   · «Ya estaban» EMPIEZA en lo que la pasada en seco ya sabía guardado y no
 *     viaja (`yaEstabanSinViajar`, de `planDeGuardado`) y suma lo que el
 *     servidor reconozca: el mismo número que la tarjeta de la pasada. Un
 *     atleta del que no viaja nada sale completo, con esa cuenta y sin llamar.
 */

import type { ResultadoCarga } from "./carga-core";
import { CUENTA_VACIA, type CuentaDeGuardado, type ResultadoGuardarAccion, type SesionAGuardar } from "./sesiones";

export interface TrabajoDeAtleta {
  atletaId: string;
  nombre: string;
  /** El atleta se crea con esta misma importación. */
  nuevo: boolean;
  /** Sus sesiones ya partidas en llamadas (`trocearSesiones`). Vacío si no viaja nada. */
  llamadas: SesionAGuardar[][];
  /** Lo que ya estaba y no viaja (`planDeGuardado`): el servidor no lo ve, y el resultado lo cuenta desde aquí. */
  yaEstabanSinViajar?: { hechas: number; planificadas: number };
  /**
   * Filas de sus ficheros que se descartaron por repetidas en la pasada en seco
   * (la misma huella en dos ZIP, o la misma sesión en dos filas): no viajan y el
   * resultado las enseña tal cual.
   */
  duplicadas?: number;
}

export interface ResultadoDeAtleta extends CuentaDeGuardado {
  atletaId: string;
  nombre: string;
  nuevo: boolean;
  /** Filas descartadas por repetidas en sus ficheros (`TrabajoDeAtleta.duplicadas`). */
  duplicadas: number;
  /** La cuenta de su carga; `null` hasta que llega su último trozo (o si no se pudo calcular). */
  carga: ResultadoCarga | null;
  errorDeCarga: string | null;
  /** Llegaron todas sus llamadas. */
  completo: boolean;
}

export interface Progreso {
  /** Atleta en curso (1 = el primero). */
  atleta: number;
  atletas: number;
  nombre: string;
  llamada: number;
  llamadas: number;
  /** Filas ya procesadas (guardadas o que ya estaban) de un total. */
  sesionesHechas: number;
  sesionesTotal: number;
}

/** Dónde se paró y por qué. */
export interface Parada {
  error: string;
  nombre: string;
  /** Posición para reanudar: el atleta (índice en `trabajos`) y la llamada (índice) que falló. */
  atleta: number;
  llamada: number;
  /** «Se paró con Ana Muestra (trozo 2 de 3): …» */
  mensaje: string;
}

export interface SalidaDelGuardado {
  porAtleta: ResultadoDeAtleta[];
  /** `null` si terminó todo. */
  parada: Parada | null;
}

export type Guardar = (
  importacionId: string,
  atletaId: string,
  filas: SesionAGuardar[],
  ultimo: boolean,
) => Promise<ResultadoGuardarAccion>;

export interface OpcionesDeGuardado {
  /** Seguir donde se paró: lo ya hecho y la posición del trozo que falló. */
  reanudar?: { porAtleta: readonly ResultadoDeAtleta[]; atleta: number; llamada: number };
  /** Antes de cada llamada: dónde va y una copia de lo conseguido hasta ahora por atleta. */
  alProgresar?: (p: Progreso, porAtleta: readonly ResultadoDeAtleta[]) => void;
}

/** El resultado de un atleta al que aún no ha llegado nada del servidor: solo lo que ya estaba sin viajar. */
export const vacioDe = (t: TrabajoDeAtleta): ResultadoDeAtleta => ({
  atletaId: t.atletaId,
  nombre: t.nombre,
  nuevo: t.nuevo,
  ...CUENTA_VACIA,
  yaEstaban: t.yaEstabanSinViajar?.hechas ?? 0,
  planificadasYaEstaban: t.yaEstabanSinViajar?.planificadas ?? 0,
  duplicadas: t.duplicadas ?? 0,
  temporadas: [],
  carga: null,
  errorDeCarga: null,
  completo: t.llamadas.length === 0,
});

const filasDe = (llamadas: readonly SesionAGuardar[][]) => llamadas.reduce((n, l) => n + l.length, 0);

/** Total de sesiones de todos los trabajos. */
export function sesionesDelTrabajo(trabajos: readonly TrabajoDeAtleta[]): number {
  return trabajos.reduce((n, t) => n + filasDe(t.llamadas), 0);
}

export async function guardarEnOrden(
  importacionId: string,
  trabajos: readonly TrabajoDeAtleta[],
  guardar: Guardar,
  opciones: OpcionesDeGuardado = {},
): Promise<SalidaDelGuardado> {
  const porAtleta: ResultadoDeAtleta[] = opciones.reanudar
    ? opciones.reanudar.porAtleta.map((r) => ({ ...r, temporadas: [...r.temporadas] }))
    : trabajos.map(vacioDe);
  const inicioAtleta = opciones.reanudar?.atleta ?? 0;
  const inicioLlamada = opciones.reanudar?.llamada ?? 0;

  const sesionesTotal = sesionesDelTrabajo(trabajos);
  // Lo que ya estaba hecho antes de empezar (al reanudar).
  let sesionesHechas = 0;
  trabajos.forEach((t, i) => {
    if (i < inicioAtleta) sesionesHechas += filasDe(t.llamadas);
    else if (i === inicioAtleta) sesionesHechas += filasDe(t.llamadas.slice(0, inicioLlamada));
  });

  for (let i = inicioAtleta; i < trabajos.length; i++) {
    const trabajo = trabajos[i];
    const resultado = porAtleta[i];
    for (let j = i === inicioAtleta ? inicioLlamada : 0; j < trabajo.llamadas.length; j++) {
      const filas = trabajo.llamadas[j];
      const ultimo = j === trabajo.llamadas.length - 1;
      opciones.alProgresar?.(
        {
          atleta: i + 1,
          atletas: trabajos.length,
          nombre: trabajo.nombre,
          llamada: j + 1,
          llamadas: trabajo.llamadas.length,
          sesionesHechas,
          sesionesTotal,
        },
        porAtleta.map((r) => ({ ...r, temporadas: [...r.temporadas] })),
      );

      let r: ResultadoGuardarAccion;
      try {
        r = await guardar(importacionId, trabajo.atletaId, filas, ultimo);
      } catch (err) {
        r = {
          ok: false,
          error: `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}). No sé si este trozo llegó a guardarse: al reintentar, lo que ya esté cuenta como «ya estaba».`,
          ...CUENTA_VACIA,
        };
      }

      if (!r.ok) {
        return {
          porAtleta,
          parada: {
            error: r.error,
            nombre: trabajo.nombre,
            atleta: i,
            llamada: j,
            mensaje: `Se paró con ${trabajo.nombre} (trozo ${j + 1} de ${trabajo.llamadas.length}): ${r.error}`,
          },
        };
      }

      resultado.guardadas += r.guardadas;
      resultado.yaEstaban += r.yaEstaban;
      resultado.descartadas += r.descartadas;
      resultado.planificadas += r.planificadas;
      resultado.planificadasYaEstaban += r.planificadasYaEstaban;
      resultado.temporadas = [...new Set([...resultado.temporadas, ...r.temporadas])].sort();
      sesionesHechas += filas.length;
      if (ultimo) {
        resultado.carga = r.carga;
        resultado.errorDeCarga = r.errorDeCarga;
        resultado.completo = true;
      }
    }
  }
  return { porAtleta, parada: null };
}
