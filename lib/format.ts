/**
 * Helpers de formato de dominio (duración, volumen, etiquetas de disciplina).
 */

/* ============================================================================
 * LOS NUEVE «SEGUNDOS → TEXTO» DE ESTE REPO, Y POR QUÉ SON NUEVE
 * ============================================================================
 *
 * Hay NUEVE funciones que convierten segundos en texto y ninguna sabía de las
 * otras. **NO se fusionan**: cada una escribe en un idioma distinto y con un
 * consumidor distinto, y unificarlas rompe cosas en silencio. El ejemplo que
 * lo cierra: en la sintaxis de intervals.icu **`m` significa MINUTOS**, así que
 * pasarle por ahí el `"800m"` de `formatVolume` querría decir *800 minutos*.
 * Por eso `icu-workout-text.ts` escribe `mtr` para los metros.
 *
 * Lo que sí hacía falta —y es lo único que se ha hecho— es que se APUNTEN entre
 * sí. Éste es el índice; cada fichero lleva una línea que devuelve aquí.
 *
 *   PANTALLA (prosa que lee el entrenador — coma decimal, `formatNumber`)
 *   1. `lib/format.ts` → `formatDuration`
 *        `45"` · `12'` · `12'30"` · `1h 30'`
 *        Tarjetas, celdas del calendario, totales. El de propósito general.
 *   2. `lib/workouts/cell-matrix.ts` → `notacionDeDosis`
 *        `20"` · `3'` · `3'30"`  (y en metros, el número crudo)
 *        La rejilla de la celda. Vive ahí y no en el panel porque los avisos
 *        que se pintan al lado los escribe `matriz-celda.ts`, que no puede
 *        importar un componente cliente.
 *   3. `components/periodization/methodology-compliance-panel.tsx`
 *        `45min` · `1h` · `1h 30min` — sólo ese panel.
 *
 *   NOTACIÓN DEL ENTRENADOR (ida y vuelta con el parser — NO tocar)
 *   4. `lib/workouts/stringify.ts` → `formatSeconds`
 *        `90"` · `2'` · `1'30"`. Es lo que él LEE cuando el copiloto le propone
 *        una sesión, y `parse(stringify(parse(t)))` tiene que volver igual.
 *   5. `lib/workouts/trainingpeaks-format.ts` → `formatSeconds`
 *        Igual de aspecto que el 4, pero su destino es la exportación a
 *        TrainingPeaks: cambiarlo cambia lo que se pega en su plataforma.
 *
 *   SE PERSISTE Y SE VUELVE A LEER (cambiarlo corrompe datos)
 *   6. `lib/workouts/structure-to-description.ts` → `formatDurationShort`
 *        Acaba en `workout_assignments.custom_description`.
 *   7. `lib/periodization/strength-volume.ts` → `formatStrengthRest`
 *        `45s` · `2m` · `1m30`. Va en el TÍTULO de la dosis de fuerza, que se
 *        guarda en BD y que relee la regex `isStrengthDoseTitle` para decidir
 *        si el sembrado es idempotente. Tocarlo resiembra duplicados.
 *
 *   SINTAXIS DE UN TERCERO
 *   8. `lib/publish/icu-workout-text.ts` → `formatDuration`
 *        `30s` · `20m` · `1m30` · `1h`. **Aquí `m` = MINUTOS.**
 *
 *   PROSA PARA UNA TOOL DE IA
 *   9. `lib/workouts/explain.ts` → `humanDuration`
 *        `45 s` · `2 min` · `1 min 30 s`. Lo consume `lib/ai/tools.ts` y viaja
 *        dentro de la respuesta a una tool: el punto inglés de su `humanDistance`
 *        es lo que el modelo espera, así que ahí NO se pone coma.
 * ==========================================================================*/

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds) || seconds <= 0) return "—";

  const s = Math.round(seconds);

  if (s < 60) {
    return `${s}\"`;
  }

  const minutes = Math.floor(s / 60);
  const remSeconds = s % 60;

  if (minutes < 60) {
    return remSeconds === 0 ? `${minutes}'` : `${minutes}'${remSeconds}\"`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;

  return remMinutes === 0 ? `${hours}h` : `${hours}h ${remMinutes}'`;
}

/* -------------------------------------------------------------------------- */
/* Números en castellano — fuente ÚNICA                                       */
/* -------------------------------------------------------------------------- */

/**
 * UN número escrito como se escribe en castellano: **coma decimal** y punto de
 * millar. `formatNumber(0.65, 2)` → `"0,65"`; `formatNumber(21556)` → `"21.556"`.
 *
 * FUENTE ÚNICA de la coma decimal en pantalla. Antes los dos criterios
 * convivían dentro del MISMO fichero (`lib/library/matriz-celda.ts` mezclaba
 * castellano e inglés en la misma prosa que lee el entrenador, y la rejilla
 * imprimía `+14.3%` justo al lado de un `+14,3%` escrito a mano), y catorce
 * sitios repetían a mano el mismo `.toFixed(n).replace(".", ",")`.
 *
 * **El agrupamiento de millar es el de `es-ES`, y que los números de CUATRO
 * cifras no lo lleven es CORRECTO.** `es-ES` define `minimumGroupingDigits = 2`
 * (la convención de la RAE): a partir de cinco cifras se agrupa y por debajo
 * no. Así, `1490` se escribe `"1490"` y `21556` se escribe `"21.556"`.
 * **No es un bug: NO lo "arregles" forzando `useGrouping: "always"`** ni
 * metiendo el punto a mano. En el repo hermano se perdieron horas haciendo
 * justo eso, y el resultado fue dejar las dos convenciones conviviendo — peor
 * que cualquiera de las dos por separado.
 *
 * Sólo para PANTALLA y prosa. La notación de entreno (parser, `stringify`,
 * intervals.icu, `.zwo`, los prompts de `lib/ai/`) escribe el punto inglés a
 * propósito y tiene sus propios formateadores: ver la nota de
 * `formatDuration`.
 */
export function formatNumber(
  value: number | null | undefined,
  decimals = 0,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("es-ES", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * El VALOR de un pace, sin unidad: `245` → `"4:05"`.
 *
 * Existe para que quien necesite el número desnudo (los dos extremos de un
 * rango de zona, que no repiten la unidad) NO tenga que partir la salida de
 * `formatPace` por el espacio. Ese `split(" ")[0]` vivía en
 * `lib/zones.ts:formatZoneRange` y era una ida y vuelta silenciosa: bastaba
 * cambiar el separador de `formatPace` para que el rango pasara a leerse
 * `"4:05 /km–4:18 /km"` sin que fallara ningún tipo ni ningún test.
 */
export function formatPaceValue(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  const s = Math.round(seconds);
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

/**
 * Formatea un pace en segundos como `mm:ss /unidad`.
 *   formatPace(120, "100m") → "2:00 /100m"
 *   formatPace(360, "km")   → "6:00 /km"
 */
export function formatPace(
  seconds: number | null | undefined,
  unit: "100m" | "km",
): string {
  const value = formatPaceValue(seconds);
  if (value === "—") return "—";
  return `${value} /${unit}`;
}

/**
 * Ciclismo: W/kg sostenibles en una zona (Z4 = umbral funcional / FTP,
 * Z6 = VO2max). En castellano: `"4,00 W/kg"`.
 */
export function formatCyclingPower(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "—" : `${formatNumber(v, 2)} W/kg`;
}

export function formatVolume(meters: number | null | undefined): string {
  if (meters == null || Number.isNaN(meters) || meters <= 0) return "—";
  if (meters >= 1000) {
    const km = meters / 1000;
    // Si es entero, sin decimales; si no, máx 2.
    return Number.isInteger(km) ? `${km}km` : `${km.toFixed(2).replace(/\.?0+$/, "")}km`;
  }
  return `${meters}m`;
}

/** Campos de objetivo de un `workout_blocks` — forma estructural mínima. */
export interface BlockTarget {
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}

/**
 * Objetivo LEGIBLE de un bloque: la DISTANCIA cuando el bloque la fija
 * (`target_volume_meters` → "19km" / "800m"), si no la DURACIÓN
 * (`target_duration_seconds` → "1h 30'"). `null` cuando no hay bloque o el
 * bloque no fija ninguna de las dos — ahí quien llama decide su fallback.
 *
 * Fuente ÚNICA del criterio distancia-antes-que-duración: lo usan la tarjeta
 * del calendario (`assignment-card.tsx`, y su fantasma de drag) y la celda del
 * calendario por día (`plan-day-calendar.tsx`). Esta última pintaba en su lugar
 * el `description` CRUDO del catálogo, cuya notación pega medida y zona sin
 * espacio en metros crudos ("400Z3", legible en piscina) — en carrera/ciclismo
 * eso degeneraba en "19000Z3": sin unidad y repitiendo la zona que la cabecera
 * de la celda ya anuncia.
 */
export function formatBlockTarget(
  block: BlockTarget | null | undefined,
): string | null {
  if (!block) return null;
  const meters = block.target_volume_meters;
  if (meters != null && meters > 0) return formatVolume(meters);
  const seconds = block.target_duration_seconds;
  if (seconds != null && seconds > 0) return formatDuration(seconds);
  return null;
}

const DISCIPLINE_LABELS: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

export function disciplineLabel(code: string): string {
  return DISCIPLINE_LABELS[code] ?? code;
}

/* -------------------------------------------------------------------------- */
/* Disponibilidad atleta                                                      */
/* -------------------------------------------------------------------------- */

/** Iniciales de día (1=L .. 7=D), índice 0 = L, índice 6 = D. */
export const WEEKDAY_LABELS = ["L", "M", "X", "J", "V", "S", "D"] as const;

/** Días de la semana ordenados (1..7). */
export const WEEKDAYS: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7];

/** Formatea un array de días disponibles como "L · M · J". */
export function formatDays(days: number[]): string {
  return WEEKDAYS.filter((d) => days.includes(d))
    .map((d) => WEEKDAY_LABELS[d - 1])
    .join(" · ");
}

/* -------------------------------------------------------------------------- */
/* Eventos de periodización                                                   */
/* -------------------------------------------------------------------------- */

export type EventTypeCode = "sprint" | "olimpico" | "medio" | "iron" | "otro";

export function eventTypeLabel(code: string | null): string {
  switch (code) {
    case "sprint":
      return "Sprint";
    case "olimpico":
      return "Olímpico";
    case "medio":
      return "Medio";
    case "iron":
      return "Ironman";
    case "otro":
      return "Otro";
    default:
      return "Sin especificar";
  }
}

