/**
 * Duración (en semanas) de un mesociclo a partir de sus fechas `YYYY-MM-DD`.
 *
 * Única fuente de verdad para "¿cuántas semanas dura este mesociclo?" en los
 * editores de estructura del plan (new-periodization-dialog / conversational-
 * periodization) y en el payload que esos editores mandan al motor de refinado
 * (`buildInitialProposal`). El número que VE el entrenador coincide así con el
 * que el sistema ENVÍA a la IA.
 *
 * Convención de FIN — se cuenta como `round((fin − inicio) / 7 días)`:
 *  - Es la misma fórmula que ya vivía inline en `buildInitialProposal`.
 *  - NO se reutiliza `weeksBetween` de `./utils`: ese helper es inclusivo
 *    (`ceil((días + 1) / 7)`) y sobrecuenta en 1 los mesociclos con frontera
 *    compartida, que es justo lo que crea "Añadir mesociclo" (nuevo.start =
 *    anterior.end). Con el redondeo exclusivo un bloque de 4 semanas se lee
 *    "4 sem" tanto si las fechas son inclusivas (splitIntoMesocycles: fin =
 *    inicio + 27 d) como compartidas (fin = inicio + 28 d).
 *
 * Las fechas se parsean a mediodía UTC (igual que el resto de `lib/periodization`)
 * para evitar off-by-one por husos/DST al restar.
 */
const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Semanas que abarca `[startDate, endDate]`, o `null` cuando no se puede
 * calcular con sentido:
 *  - falta alguna de las dos fechas (fila recién añadida / sin rellenar),
 *  - alguna fecha no es parseable,
 *  - `end < start` (defensivo).
 *
 * Con fechas válidas y `end >= start` devuelve un entero `>= 1` (un mesociclo
 * de fechas iguales — zero-span recién añadido — cuenta como 1 semana, igual
 * que hace el motor de refinado).
 */
export function mesocycleWeeks(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): number | null {
  if (!startDate || !endDate) return null;
  const startMs = new Date(`${startDate}T12:00:00Z`).getTime();
  const endMs = new Date(`${endDate}T12:00:00Z`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return null;
  if (endMs < startMs) return null;
  return Math.max(1, Math.round((endMs - startMs) / MS_PER_WEEK));
}

/**
 * Suma de las semanas de todos los mesociclos con fechas válidas. Los
 * mesociclos con duración indeterminada (`mesocycleWeeks` → `null`) no suman.
 * Coincide con la suma de lo que se pinta fila a fila.
 */
export function totalPlanWeeks(
  mesos: ReadonlyArray<{ start_date: string; end_date: string }>,
): number {
  return mesos.reduce(
    (acc, m) => acc + (mesocycleWeeks(m.start_date, m.end_date) ?? 0),
    0,
  );
}
