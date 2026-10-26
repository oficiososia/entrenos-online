/**
 * EL RESULTADO POR ATLETA — la tabla que cierra una importación: por atleta,
 * cuántas sesiones hechas son NUEVAS, cuántas YA ESTABAN (de otra importación:
 * reimportar no duplica), cuántas filas eran DUPLICADAS en sus propios ficheros
 * (descartadas en la pasada en seco) y cuántas sesiones que ya estaban se han
 * ACTUALIZADO (sus ficheros de entreno .FIT les completaron o corrigieron NP,
 * ritmo o MMP). Más los días planificados que entraron en el corpus.
 *
 * Junta lo que ya cuentan otros: `guardar-en-orden.ts` (nuevas, ya estaban,
 * duplicadas, días planificados) y `entrenos.ts` (las completadas de la
 * potencia). Aquí no se cuenta nada nuevo: solo se pone en filas.
 *
 * Lo pinta `components/athletes/importar-tp/sesiones-importadas.tsx`. Puro.
 */

import type { ResultadoDeAtleta } from "./guardar-en-orden";

export interface FilaDelResumen {
  atletaId: string;
  nombre: string;
  nuevas: number;
  yaEstaban: number;
  duplicadas: number;
  /**
   * Sesiones que ya estaban y a las que esta importación ha completado algo.
   * `null` = esta importación no llevaba ficheros de entreno (no aplica);
   * `"pendiente"` = la potencia de este atleta aún se está guardando.
   */
  actualizadas: number | null | "pendiente";
  planificadas: number;
  planificadasYaEstaban: number;
}

/** Lo que dice la potencia de cada atleta: sus completadas, o que aún no ha terminado. */
export type ActualizadasPorAtleta = ReadonlyMap<string, number | "pendiente">;

export function resumenPorAtleta(
  porAtleta: readonly ResultadoDeAtleta[],
  actualizadas: ActualizadasPorAtleta | null = null,
): FilaDelResumen[] {
  return porAtleta.map((a) => ({
    atletaId: a.atletaId,
    nombre: a.nombre,
    nuevas: a.guardadas,
    yaEstaban: a.yaEstaban,
    duplicadas: a.duplicadas,
    actualizadas: actualizadas ? (actualizadas.get(a.atletaId) ?? 0) : null,
    planificadas: a.planificadas,
    planificadasYaEstaban: a.planificadasYaEstaban,
  }));
}

/** La fila de totales (solo con más de un atleta tiene sentido pintarla). */
export function totalDelResumen(filas: readonly FilaDelResumen[]): Omit<FilaDelResumen, "atletaId" | "nombre"> {
  const suma = (k: "nuevas" | "yaEstaban" | "duplicadas" | "planificadas" | "planificadasYaEstaban") =>
    filas.reduce((n, f) => n + f[k], 0);
  const conActualizadas = filas.filter((f) => f.actualizadas !== null);
  const actualizadas =
    conActualizadas.length === 0
      ? null
      : conActualizadas.some((f) => f.actualizadas === "pendiente")
        ? "pendiente"
        : conActualizadas.reduce((n, f) => n + (f.actualizadas as number), 0);
  return {
    nuevas: suma("nuevas"),
    yaEstaban: suma("yaEstaban"),
    duplicadas: suma("duplicadas"),
    actualizadas,
    planificadas: suma("planificadas"),
    planificadasYaEstaban: suma("planificadasYaEstaban"),
  };
}
