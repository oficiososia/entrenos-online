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
 * En F1 las sesiones NO se guardan: estas cifras dicen lo que traían los
 * ficheros que el entrenador enseñó, no lo que se escribió.
 *
 * Puro.
 */

import type { PasadaEnSeco } from "./pasada-en-seco";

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
  /** Filas repetidas entre ZIP (descartadas). */
  repetidas: number;
  /** Ficheros que se enseñaron sin atleta asignado. */
  sinAsignar: number;
}

export const RESUMEN_VACIO: ResumenGuardado = {
  ficheros: 0,
  atletasConFicheros: 0,
  filasUnicas: 0,
  hechas: 0,
  planificadas: 0,
  repetidas: 0,
  sinAsignar: 0,
};

export function resumenDeLaPasada(pasada: PasadaEnSeco): ResumenGuardado {
  return {
    ficheros: pasada.atletas.reduce((n, a) => n + a.ficheros.length, 0),
    atletasConFicheros: pasada.atletas.length,
    filasUnicas: pasada.atletas.reduce((n, a) => n + a.filasUnicas, 0),
    hechas: pasada.atletas.reduce((n, a) => n + a.hechasQueEntran, 0),
    planificadas: pasada.atletas.reduce((n, a) => n + a.planificadasQueEntran, 0),
    repetidas: pasada.atletas.reduce((n, a) => n + a.repetidasEntreZip, 0),
    sinAsignar: pasada.sinAsignar.length,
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
