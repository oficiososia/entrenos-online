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
 * entrenador enseñó), no el recuento de lo escrito: las sesiones realmente
 * guardadas se cuentan contra la base (`anteriores.ts`). Lo único que se
 * añade después es `sesionesBorradas` y `planificadasBorradas`, que anota
 * `deshacer-core.ts` al deshacer.
 *
 * Puro.
 */

import { temporadasConPlanificadas, type PasadaEnSeco } from "./pasada-en-seco";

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
  /** De las que entraban, las que se fundían con Strava o intervals.icu. */
  fundidas: number;
  /** De las que entraban, las que iban solas. */
  solas: number;
  /** Sesiones de TrainingPeaks que borró «Deshacer» (0 mientras la importación está en pie). */
  sesionesBorradas: number;
  /** Días planificados del corpus que borró «Deshacer». */
  planificadasBorradas: number;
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
  sesionesBorradas: 0,
  planificadasBorradas: 0,
};

export function resumenDeLaPasada(pasada: PasadaEnSeco): ResumenGuardado {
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
    sesionesBorradas: 0,
    planificadasBorradas: 0,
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
