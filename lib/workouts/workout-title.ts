/**
 * Título legible de un entreno de catálogo — PURO, fuente ÚNICA.
 *
 * Por qué existe: un workout suelto no tiene nombre propio, solo su bloque
 * (disciplina + objetivo). Titularlo "Ciclismo · Desarrollo" es correcto pero
 * NO distingue: en dos semanas de plan real salen tres entrenos con ese mismo
 * título, y al importarlos a la Workout Library de TrainingPeaks el entrenador
 * ve una lista de nombres repetidos que no puede colocar sin abrir uno a uno.
 * El dato que los distingue es la DESCRIPCIÓN ("8x(60\"Z6 r':60\"Z1 + 40\"Z7)"),
 * así que entra en el título.
 *
 * Lo consumen las tres salidas que enseñan un nombre al entrenador o a TP:
 * el `<name>` del `.zwo` (lib/workouts/zwo-assignment.ts) y las dos rutas del
 * export (lib/export/trainingpeaks.ts, lib/export/export-queries.ts).
 */

import { disciplineLabel } from "@/lib/format";

/**
 * Longitud máxima de la parte de descripción. TrainingPeaks admite 500
 * caracteres de título, así que el límite no es suyo: es de legibilidad (y de
 * que el nombre de fichero, que se corta a 60, siga siendo reconocible).
 */
const MAX_DESC_CHARS = 60;

/** Colapsa saltos de línea y espacios repetidos a una sola línea. */
function singleLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Recorta a `MAX_DESC_CHARS` por el último espacio anterior al corte (para no
 * partir una serie por la mitad) y añade puntos suspensivos.
 */
function truncate(text: string): string {
  if (text.length <= MAX_DESC_CHARS) return text;
  const cut = text.slice(0, MAX_DESC_CHARS);
  const lastSpace = cut.lastIndexOf(" ");
  // Sin espacio útil (una serie larga sin espacios) cortamos en seco.
  const stem = lastSpace > MAX_DESC_CHARS / 2 ? cut.slice(0, lastSpace) : cut;
  return `${stem.trimEnd()}…`;
}

/**
 * Compone "Ciclismo · Desarrollo · 8x(60\"Z6 r':60\"Z1 + 40\"Z7)".
 *
 * Devuelve `null` si no hay NADA con lo que titular (ni objetivo ni
 * descripción) — el llamante decide su propio fallback, que hoy es
 * `Entrenamiento #<id>`.
 */
export function workoutDisplayTitle(input: {
  disciplineCode: string;
  objectiveName: string | null;
  description: string | null;
}): string | null {
  const desc = input.description ? truncate(singleLine(input.description)) : "";
  const objective = input.objectiveName?.trim() ?? "";
  if (!desc && !objective) return null;

  const discipline = input.disciplineCode
    ? disciplineLabel(input.disciplineCode)
    : "";

  return [discipline, objective, desc].filter((p) => p.length > 0).join(" · ");
}
