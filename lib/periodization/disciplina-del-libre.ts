/**
 * disciplina-del-libre.ts — DE QUÉ DEPORTE ES un entreno «Libre» (una
 * asignación sin entreno del catálogo ni sesión: solo `custom_description`).
 * El Libre no tiene columna de disciplina; la dice su PRIMERA LÍNEA, con la
 * cabecera que escribe el importador de lo planificado de TrainingPeaks
 * (`lib/importacion-tp/planificadas-al-calendario.ts`, que usa estas mismas
 * etiquetas): «Ciclismo», «Carrera · Rodaje largo», «Fuerza · 3 x 8 …».
 *
 * La regla es ESTRICTA a propósito: el primer trozo de la primera línea
 * (antes de « · ») tiene que ser la etiqueta entera, sin más palabras. «Carrera
 * suave 40'» escrito a mano NO es carrera para la cuenta: adivinar un deporte
 * de una frase libre es inventar horas. Sin etiqueta, `null` (no cuenta).
 *
 * Lo usa la cuenta única (`totales-por-disciplina.ts`, `medirAsignacion`):
 * así el Libre cuenta su sesión y su `planned_duration_s` en su deporte, en
 * TODOS los sitios que la usan. PURO; lo prueba `disciplina-del-libre.test.ts`.
 *
 * `conCabecera` es el camino de vuelta: un texto que ya SABE su deporte (un
 * hueco de texto del plan del grupo tiene `discipline`) y lo escribió sin
 * cabecera («Rodaje 45' Z2…») la recibe al llegar al atleta («Aplicar»,
 * `entrenoConCabecera` en lib/grupos/aplicar-plan.ts), y así cuenta, se
 * publica y se pinta en su deporte. No adivina nada: el deporte lo da el hueco.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";

/** La etiqueta de la cabecera del Libre por deporte de resistencia (la escribe el importador). */
export const ETIQUETA_DEL_LIBRE: Record<DisciplineCode, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

/** La etiqueta de la cabecera de un Libre de fuerza. */
export const ETIQUETA_DEL_LIBRE_DE_FUERZA = "Fuerza";

/** El separador entre la etiqueta y el título en la cabecera. */
export const SEPARADOR_DE_CABECERA = " · ";

/**
 * El deporte de un Libre por su primera línea: la disciplina, `"gimnasio"`
 * para la fuerza (el código con el que cuenta la fuerza), o `null` si la
 * primera línea no empieza por una etiqueta entera.
 */
export function disciplinaDelLibre(texto: string | null | undefined): DisciplineCode | "gimnasio" | null {
  if (!texto) return null;
  const primera = texto.split(/\r?\n/, 1)[0] ?? "";
  const etiqueta = primera.split(SEPARADOR_DE_CABECERA.trim(), 1)[0]!.trim().toLocaleLowerCase("es");
  if (etiqueta === "") return null;
  if (etiqueta === ETIQUETA_DEL_LIBRE_DE_FUERZA.toLocaleLowerCase("es")) return "gimnasio";
  for (const [code, e] of Object.entries(ETIQUETA_DEL_LIBRE) as Array<[DisciplineCode, string]>) {
    if (etiqueta === e.toLocaleLowerCase("es")) return code;
  }
  return null;
}

/**
 * El texto con la cabecera de su deporte en la primera línea («Carrera» + salto
 * + el texto tal cual), si no la trae ya. Un texto con cabecera (aunque sea de
 * otro deporte) o un deporte sin etiqueta se devuelven igual. PURA.
 */
export function conCabecera(texto: string, disciplina: string | null | undefined): string {
  if (!texto.trim() || disciplinaDelLibre(texto) != null) return texto;
  const etiqueta =
    disciplina === "gimnasio" ? ETIQUETA_DEL_LIBRE_DE_FUERZA : (ETIQUETA_DEL_LIBRE as Record<string, string>)[disciplina ?? ""];
  return etiqueta ? `${etiqueta}\n${texto}` : texto;
}

/**
 * Un Libre partido en su CABECERA (la primera línea, si es una etiqueta de
 * `disciplinaDelLibre`) y su CUERPO (lo de debajo: la descripción tal cual).
 * Sin cabecera reconocida, todo es cuerpo. `volver(cuerpo)` lo recompone con
 * la misma cabecera. Lo usa «Duplicar y progresar» para subir el cuerpo de un
 * texto sin tocar su cabecera (progresar-texto.ts, desde duplicar-huecos.ts).
 */
export function partirLibre(texto: string): { cabecera: string | null; cuerpo: string; volver: (cuerpo: string) => string } {
  if (disciplinaDelLibre(texto) == null) return { cabecera: null, cuerpo: texto, volver: (c) => c };
  const salto = texto.match(/\r?\n/);
  if (!salto || salto.index == null) return { cabecera: texto, cuerpo: "", volver: () => texto };
  const cabecera = texto.slice(0, salto.index);
  const sep = salto[0];
  return { cabecera, cuerpo: texto.slice(salto.index + sep.length), volver: (c) => `${cabecera}${sep}${c}` };
}

/**
 * El deporte de una asignación LIBRE: el que trae la propia asignación si lo
 * trae (`discipline`: el hueco del grupo aplicado sin cabecera le pasa el suyo,
 * rama fix/pantalla-y-aplicar) y, si no, el de su cabecera
 * (`disciplinaDelLibre`). La propia manda: es un dato; la cabecera es texto.
 * Un valor propio que no es un deporte conocido no cuenta y cae a la cabecera.
 *
 * La usan la disciplina de una asignación para rodillo e intervals.icu
 * (`disciplinaDeAsignacion`, `lib/publish/sesion-para-pegar.ts`) y las piezas
 * del Libre que se publican (`lib/publish/piezas-de-asignacion.ts`).
 */
export function disciplinaDeUnLibre(a: {
  discipline?: string | null;
  custom_description: string | null | undefined;
}): DisciplineCode | "gimnasio" | null {
  const propia = (a.discipline ?? "").trim().toLocaleLowerCase("es");
  if (propia === "gimnasio" || propia === "fuerza") return "gimnasio";
  if (Object.hasOwn(ETIQUETA_DEL_LIBRE, propia)) return propia as DisciplineCode;
  return disciplinaDelLibre(a.custom_description);
}
