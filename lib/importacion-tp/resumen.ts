/**
 * EL RESUMEN QUE QUEDA APUNTADO — las cifras de la pasada en seco que se
 * guardan en `tp_importaciones.resumen` para enseñarlas luego en «Importaciones
 * anteriores».
 *
 * Solo números, sin nombres de atletas ni de ficheros: la fila ya identifica a
 * los atletas por su id (`atletas_creados`), y lo que sirve para reconocer una
 * importación meses después es cuánto traía. Lo escribe la pantalla al aplicar
 * y lo leen `anteriores.ts` y la lista de «Importaciones anteriores».
 *
 * Son las cifras de la PASADA EN SECO (lo que traían los ficheros que el
 * entrenador enseñó), no el recuento de lo escrito: lo realmente guardado se
 * cuenta contra la base (`anteriores.ts`). `potencias` es la cifra del botón
 * («Importar la potencia de N sesiones»), con la MISMA cuenta
 * (`potenciasQueEntran`), y `recorridos`, la de los recorridos que iban a
 * guardarse (`recorridosQueEntran`). Lo único que se añade después es
 * `sesionesBorradas`, `planificadasBorradas`, `potenciasBorradas` y
 * `recorridosBorrados`, que anota `deshacer-core.ts` al deshacer.
 *
 * Una fila de antes de que existiera una cifra la lee como 0, y la lista no
 * pinta ceros de estas cifras: de lo que no se sabe no dice nada.
 *
 * Puro.
 */

import { temporadasConPlanificadas, type PasadaEnSeco } from "./pasada-en-seco";
import { potenciasQueEntran, potenciasQueSeCompletan, recorridosQueEntran, type EntrenosDeAtleta, type RecorridosDeAtleta } from "./pasada-entrenos";

export interface ResumenGuardado {
  /** Ficheros que se enseñaron y estaban asignados a un atleta. */
  ficheros: number;
  /** Atletas con ficheros. */
  atletasConFicheros: number;
  /** Filas distintas tras quitar las repetidas entre ZIP. */
  filasUnicas: number;
  /** Sesiones hechas que habrían entrado. */
  hechas: number;
  /** Días planificados que habrían ido al corpus. */
  planificadas: number;
  /** Temporadas del corpus a las que iban esos días (sumadas entre atletas). */
  temporadas: number;
  /** Filas repetidas entre ZIP (descartadas). */
  repetidas: number;
  /** Ficheros que se enseñaron sin atleta asignado. */
  sinAsignar: number;
  /** Sesiones hechas que ya estaban guardadas de otra importación (no se pisan). */
  yaEstaban: number;
  /** De las que entraban, las que se fundían con intervals.icu. */
  fundidas: number;
  /** De las que entraban, las que iban solas. */
  solas: number;
  /** Sesiones a las que se iba a guardar la potencia de sus ficheros de entreno (.FIT). */
  potencias: number;
  /** Sesiones que ya tenían su potencia y a las que los ficheros iban a COMPLETAR algo (NP, ritmo, MMP más larga). */
  potenciasCompletadas: number;
  /** Recorridos (trazas resumidas de bici y carrera al aire libre) que iban a guardarse de sus ficheros. */
  recorridos: number;
  /** Sesiones de TrainingPeaks que borró «Deshacer» (0 mientras la importación está en pie). */
  sesionesBorradas: number;
  /** Días planificados del corpus que borró «Deshacer». */
  planificadasBorradas: number;
  /** Sesiones a las que «Deshacer» quitó la potencia que guardó la importación. */
  potenciasBorradas: number;
  /** Recorridos que borró «Deshacer». */
  recorridosBorrados: number;
}

export const RESUMEN_VACIO: ResumenGuardado = {
  ficheros: 0,
  atletasConFicheros: 0,
  filasUnicas: 0,
  hechas: 0,
  planificadas: 0,
  temporadas: 0,
  repetidas: 0,
  sinAsignar: 0,
  yaEstaban: 0,
  fundidas: 0,
  solas: 0,
  potencias: 0,
  potenciasCompletadas: 0,
  recorridos: 0,
  sesionesBorradas: 0,
  planificadasBorradas: 0,
  potenciasBorradas: 0,
  recorridosBorrados: 0,
};

/** Las cifras de la pasada en seco: la de las filas y la de los ficheros de entreno de cada atleta. */
export function resumenDeLaPasada(
  pasada: PasadaEnSeco,
  entrenosDeAtletas: Iterable<EntrenosDeAtleta | null> = [],
  recorridosDeAtletas: Iterable<RecorridosDeAtleta | null> = [],
): ResumenGuardado {
  const entrenos = [...entrenosDeAtletas];
  return {
    ficheros: pasada.atletas.reduce((n, a) => n + a.ficheros.length, 0),
    atletasConFicheros: pasada.atletas.length,
    filasUnicas: pasada.atletas.reduce((n, a) => n + a.filasUnicas, 0),
    hechas: pasada.atletas.reduce((n, a) => n + a.hechasQueEntran, 0),
    planificadas: pasada.atletas.reduce((n, a) => n + a.planificadasQueEntran, 0),
    temporadas: temporadasConPlanificadas(pasada),
    repetidas: pasada.atletas.reduce((n, a) => n + a.repetidasEntreZip, 0),
    sinAsignar: pasada.sinAsignar.length,
    yaEstaban: pasada.atletas.reduce((n, a) => n + a.hechasYaEstaban, 0),
    fundidas: pasada.atletas.reduce((n, a) => n + (a.cruce?.fundidas ?? 0), 0),
    solas: pasada.atletas.reduce((n, a) => n + (a.cruce?.solas ?? 0), 0),
    potencias: potenciasQueEntran(entrenos),
    potenciasCompletadas: potenciasQueSeCompletan(entrenos),
    recorridos: recorridosQueEntran(recorridosDeAtletas),
    sesionesBorradas: 0,
    planificadasBorradas: 0,
    potenciasBorradas: 0,
    recorridosBorrados: 0,
  };
}

/**
 * Lo que dice el `resumen` jsonb de una fila leída de la base. Defensivo: una
 * fila vieja o con otra forma da `null`, no un número inventado.
 */
export function leerResumen(crudo: unknown): ResumenGuardado | null {
  if (crudo === null || typeof crudo !== "object" || Array.isArray(crudo)) return null;
  const o = crudo as Record<string, unknown>;
  const out: ResumenGuardado = { ...RESUMEN_VACIO };
  let alguno = false;
  for (const k of Object.keys(RESUMEN_VACIO) as Array<keyof ResumenGuardado>) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) {
      out[k] = v;
      alguno = true;
    }
  }
  return alguno ? out : null;
}
