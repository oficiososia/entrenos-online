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
 * pasarle por ahí el `"800 m"` de `formatVolume` querría decir *800 minutos*.
 * Por eso `icu-workout-text.ts` escribe `mtr` para los metros.
 *
 * Lo que sí hacía falta —y es lo único que se ha hecho— es que se APUNTEN entre
 * sí. Éste es el índice; cada fichero lleva una línea que devuelve aquí.
 *
 *   PANTALLA (prosa que lee el entrenador — coma decimal, `formatNumber`)
 *   1. `lib/format.ts` → `formatDuration`
 *        `45"` · `12'` · `12'30"` · `1h 30'`
 *        Tarjetas, celdas del calendario, totales. El de propósito general.
 *   2. `lib/workouts/grano.ts` → `notacionDeDosis`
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
 *
 *   COLUMNAS DE TOTALES
 *  10. `lib/format.ts` → `formatHorasMinutos`
 *        `9:45` · `0:30`. Horas y minutos pegados, para sumas que se leen de
 *        un vistazo (el resumen de la semana) y las celdas h:mm de la Foto
 *        (que lo vuelve a leer con su `parseHHMM`; allí sin valor es «» y un
 *        negativo es «0:00», por sus opciones).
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

/**
 * Segundos → `h:mm` (`34200` → `"9:30"`), redondeando al minuto. Para sumas de
 * una columna de totales. `null`, no finito o negativo → `"—"`; `0` → `"0:00"`
 * (un total de cero ES un total, a diferencia de `formatDuration`, que usa el
 * guion para «sin duración»).
 *
 * Opciones (las celdas h:mm de la Foto, que se editan y se vuelven a leer):
 * `sinValor` es lo que se pinta sin dato (por defecto `"—"`) y
 * `negativoComoCero` pinta un negativo como `"0:00"` en vez de «sin valor».
 *
 * `conSigno` es para una DIFERENCIA (la fila Δ de la tabla de volúmenes):
 * `+3:20` · `-1:05` · `0:00`, con el mismo signo que `formatNumberConSigno`
 * (redondeado al minuto ANTES del signo: −20 s es `0:00`, no `-0:00`).
 */
export function formatHorasMinutos(
  seconds: number | null | undefined,
  opts: { sinValor?: string; negativoComoCero?: boolean; conSigno?: boolean } = {},
): string {
  const sinValor = opts.sinValor ?? "—";
  if (seconds == null || !Number.isFinite(seconds)) return sinValor;
  if (opts.conSigno) {
    const minutos = Math.round(seconds / 60);
    if (minutos === 0) return formatHorasMinutos(0);
    return `${minutos > 0 ? "+" : "-"}${formatHorasMinutos(Math.abs(minutos) * 60)}`;
  }
  if (seconds < 0 && !opts.negativoComoCero) return sinValor;
  const minutosTotales = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(minutosTotales / 60);
  const m = minutosTotales % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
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
 *
 * ── `decimals: "auto"` — LOS QUE EL NÚMERO TRAIGA (2026-08-30) ───────────────
 * Cuando en la MISMA fila conviven números de precisiones distintas, no hay un
 * `decimals` fijo que valga: cualquiera que elijas miente en la mitad de los
 * casos. El panel de cumplimiento es el caso puro — su fila es
 * «23,33% obj / 18,8% plan · −4,5%» y ahí conviven tres precisiones:
 * `target_pct` viene de `microcycle_zone_targets` (**medido: 965 filas con dos
 * decimales y 35 con uno**), mientras que `plan_pct` y `delta` los calcula
 * `compliance.ts` con `Math.round(x * 10) / 10`, o sea uno como mucho. Con
 * `2` fijo, esas 35 estrenarían un decimal que el entrenador no escribió; con
 * `1` fijo, las otras 965 perderían el que sí escribió.
 *
 * **Los decimales se LEEN de `String(value)`, no se calculan.** Calcularlos
 * (`v % 1`, `v * 100`…) mete ruido de coma flotante: `0.02 * 100` es
 * `2.0000000000000004` en IEEE-754, y de ahí saldría un tercer decimal que no
 * escribió nadie. Por eso el tope de `MAX_DECIMALES_AUTO`: si un valor llega ya
 * contaminado, se corta donde `Intl` corta por defecto en vez de escupir sus
 * dieciséis dígitos de basura.
 *
 * `"auto"` es para eso y sólo para eso. Si sabes la precisión de lo que
 * escribes —W/kg son dos, la continuidad de la rejilla son tres—, **pásala como
 * número**: es más explícita y no depende de cómo llegue el dato.
 */
export function formatNumber(
  value: number | null | undefined,
  decimals: number | "auto" = 0,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const d = decimals === "auto" ? decimalesQueTrae(value) : decimals;
  return value.toLocaleString("es-ES", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

/**
 * Un número CON SU SIGNO y la coma decimal de la casa (`formatNumber`):
 * `3.46` → `"+3,5"`, `-31` → `"-31"`, `0` → `"0"`. Lo usan el TSB y la rampa
 * de la Foto y del mapa: la misma cifra se escribe igual en las dos.
 */
export function formatNumberConSigno(value: number, decimals = 0): string {
  // Redondeado ANTES del signo: `-0,04` con un decimal es «0,0», no «-0,0».
  const r = Number(value.toFixed(decimals));
  if (r === 0) return formatNumber(0, decimals);
  return r > 0 ? `+${formatNumber(r, decimals)}` : formatNumber(r, decimals);
}

/**
 * Tope de `decimals: "auto"`. Es el `maximumFractionDigits` que `Intl` usa por
 * defecto, así que cortar aquí no inventa un criterio nuevo: reproduce el que
 * ya aplicaría `toLocaleString` sin opciones.
 */
const MAX_DECIMALES_AUTO = 3;

/** Cuántos decimales TRAE escritos un número, leídos de `String(v)`. */
function decimalesQueTrae(value: number): number {
  const s = String(value);
  // Notación exponencial (`1e-7`): no hay decimales que leer en el texto.
  if (s.includes("e") || s.includes("E")) return MAX_DECIMALES_AUTO;
  const punto = s.indexOf(".");
  if (punto === -1) return 0;
  return Math.min(s.length - punto - 1, MAX_DECIMALES_AUTO);
}

/**
 * Segundos → reloj con segundos: `"4:59"`, `"45:32"`, `"1:23:45"`. Para los
 * tiempos de parciales, vueltas y largos, donde los segundos importan. `null`,
 * no finito o negativo → `"—"`.
 */
export function formatReloj(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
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

/**
 * EL VOLUMEN, EN METROS CRUDOS: `2350` → `"2350 m"`. Nunca en kilómetros.
 *
 * Antes esto pasaba a km por encima de 1.000 y escribía `"2.35km"`. Decisión
 * del entrenador (2026-08-29): **metros crudos**. No es una preferencia
 * estética, es que **en sus dos años de notación no hay ni un solo decimal**,
 * ni con coma ni con punto: escribe `2350`, `400Z3`, `1500`. La palabra «km»
 * aparece 3 veces en todo el corpus y siempre entera (`4km`). Un `2.35km`
 * generado por la app no es su idioma — y encima el punto es el separador
 * inglés, justo lo que `formatNumber` existe para no volver a mezclar.
 *
 * **El agrupamiento es el de `formatNumber`, y que los cuatro dígitos no lo
 * lleven es CORRECTO** (`es-ES`, `minimumGroupingDigits = 2`): `1490` se
 * escribe `"1490 m"` y `21556` se escribe `"21.556 m"`. Está explicado entero
 * en `formatNumber`; no lo "arregles" forzando `useGrouping: "always"`.
 *
 * Con el ESPACIO delante de la unidad, que es lo que ya escribían los tres
 * formateadores manuales del repo por debajo de 1.000 (`${m} m`) y lo que usa
 * la propia nota de `formatNumber` («1490 m», «21.556 m»). Sin él, `21.556m`
 * pega el punto de millar a la unidad y se lee fatal.
 *
 * **Esto NO vale para una distancia real recorrida.** Una salida de bici de
 * Strava son 60 km, no 60.000 m: eso lo escribe `formatKm` en
 * `components/carga/*`, y sigue en kilómetros a propósito. Aquí se formatea el
 * volumen PRESCRITO de un bloque o de una serie, que es lo que él escribe en
 * metros.
 */
export function formatVolume(meters: number | null | undefined): string {
  if (meters == null || Number.isNaN(meters) || meters <= 0) return "—";
  return `${formatNumber(meters)} m`;
}

/** Campos de objetivo de un `workout_blocks` — forma estructural mínima. */
export interface BlockTarget {
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}

/* ── SUELOS DE CREDIBILIDAD DE UNA MEDIDA DE BLOQUE ──────────────────────────
   Por debajo de esto, el número guardado no es un volumen de entrenamiento: es
   basura de importación. Salieron del arreglo de la ficha del bloque del
   2026-08-19 (`app/(app)/library/blocks/[blockId]/page.tsx`), donde vivían como
   dos literales sueltos; viven aquí para que la ficha y el calendario juzguen
   con la MISMA vara.

   Los suelos no se eligieron a ojo. Medido sobre los 502 bloques (service role,
   paginado, contrastado con `count: exact`): el volumen en metros más pequeño
   que se sostiene es de 75 m en natación y de 600 m en carrera, y la duración
   más pequeña que se sostiene está muy por encima del minuto. Lo que cae por
   debajo son las 28 medidas imposibles de siempre — 23 bloques de ciclismo con
   un `target_volume_meters` de 1 a 10 y 5 de carrera. */
export const MEDIDA_MINIMA_CREIBLE_M = 50;
export const MEDIDA_MINIMA_CREIBLE_S = 120;

/**
 * Objetivo LEGIBLE de un bloque: la DISTANCIA cuando el bloque la fija
 * (`target_volume_meters` → "19.000 m" / "800 m"), si no la DURACIÓN
 * (`target_duration_seconds` → "1h 30'"). `null` cuando no hay bloque, cuando
 * el bloque no fija ninguna de las dos, o cuando lo que fija no se sostiene
 * — ahí quien llama decide su fallback.
 *
 * Fuente ÚNICA del criterio distancia-antes-que-duración: lo usan la tarjeta
 * del calendario (`assignment-card.tsx`, y su fantasma de drag) y la celda del
 * calendario por día (`plan-day-calendar.tsx`). Esta última pintaba en su lugar
 * el `description` CRUDO del catálogo, cuya notación pega medida y zona sin
 * espacio en metros crudos ("400Z3", legible en piscina) — en carrera/ciclismo
 * eso degeneraba en "19000Z3": sin unidad y repitiendo la zona que la cabecera
 * de la celda ya anuncia. (Con el volumen en metros crudos el número vuelve a
 * ser el mismo, pero con unidad y sin la zona pegada: "19.000 m".)
 *
 * ── POR QUÉ HAY UN SUELO (2026-08-29) ────────────────────────────────────────
 * Porque sin él esta función mentía. `workout_blocks.target_volume_meters`
 * trae, en 23 bloques de ciclismo, un CONTEO DE REPETICIONES en vez de metros:
 * el bloque 154 (ciclismo·Z6·desarrollo_activar·N10) guarda un 10 que es el
 * `2x(5x(…))` de su peldaño base, y el calendario lo pintaba como **«10m»**
 * encima de una salida de bici de 20 minutos en Z6. Ciclismo se mide en tiempo
 * en esta app (747 de sus 750 peldaños van en segundos), así que ninguno de
 * esos 23 bloques debería llevar metros siquiera.
 *
 * Medido antes y después sobre los 502 bloques y las 2.716 asignaciones reales:
 * **28 bloques** cambian de etiqueta (23 de ciclismo con «1m»…«10m», 4 de
 * carrera Z8 con «1'» y el bloque 40 con «8m» sobre peldaños de 13 km) y con
 * ellos **269 asignaciones** del calendario dejan de anunciar una medida falsa.
 * Los legítimos no se tocan: siguen pintando metros 136 bloques de natación
 * (mínimo 75 m) y 63 de carrera (mínimo 600 m).
 *
 * Esto tapa la mentira EN PANTALLA, no la arregla en la base: el dato guardado
 * sigue siendo un conteo de repeticiones en una columna de metros. Como el
 * número correcto para esos 23 no es reconstruible en metros —su volumen es
 * tiempo, y ya vive en `zone_volume_seconds`— lo que toca ahí es dejarlo sin
 * medir (`target_volume_meters = null`), y eso se escribe en `workout_blocks`.
 */
export function formatBlockTarget(
  block: BlockTarget | null | undefined,
): string | null {
  if (!block) return null;
  const meters = block.target_volume_meters;
  if (meters != null && meters >= MEDIDA_MINIMA_CREIBLE_M) return formatVolume(meters);
  const seconds = block.target_duration_seconds;
  if (seconds != null && seconds >= MEDIDA_MINIMA_CREIBLE_S) return formatDuration(seconds);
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

/** Nombres de día (1=lunes .. 7=domingo), para el nombre accesible de cada inicial. */
export const WEEKDAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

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

