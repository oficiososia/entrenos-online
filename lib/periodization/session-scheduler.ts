/**
 * session-scheduler.ts — Coloca las sesiones prescritas de una semana en los
 * DÍAS, como un entrenador: es la capa que faltaba DEBAJO de la foto (la foto da
 * cuántas sesiones por zona/disciplina; esto decide QUÉ DÍA va cada una).
 *
 * Reglas de entrenador y su nivel de evidencia (brief recuperación/interferencia
 * 2026-07-02):
 *   - ≤1 sesión DURA (objetivo Z4+) por día → nunca dos duras el mismo día.
 *     [HEURISTICA, no [evidencia]]: NO existe estudio que mida interferencia de
 *     dos sesiones duras de distinta disciplina de RESISTENCIA el mismo día. El
 *     "interference effect" (Hickson 1980; Wilson 2012 meta; Robineau 2016) es
 *     FUERZA+resistencia, no resistencia+resistencia. Regla defendible extrapolada
 *     (Robineau: ≥6h entre concurrentes), no medida. Documentado honestamente.
 *   - ≥ `minRestDaysBetweenHard` (≈48-72h) entre duras del mismo sistema:
 *     [evidencia] recuperación glucógeno/DOMS 48-72h; día-duro/día-fácil con
 *     duras en Ma/Ju/Sa (Tønnessen 2024, Sports Med 54(11):2935; consenso de 12
 *     entrenadores olímpicos, cualitativo — no RCT).
 *   - ≤ `maxSessionsPerDay` (dobles fácil+fácil / fácil+dura sí; dura+dura no —
 *     solo documentada en remo/patinaje). Twice-a-day habitual; ≥6h entre dobles.
 *   - Solo días en `availableDays`.
 * Si no se pueden cumplir, NO falla: coloca lo mejor posible y devuelve
 * `warnings` explícitos (nunca truncado en silencio).
 *
 * PINES EXACTOS — LA MINI SEMANA DEL BLOQUE (F6,
 * docs/specs/mini-semana-mesociclo/propuesta.md §5.1). En un bloque con mini
 * semana propia cada sesión tipo llega como un pin `kind: "exact"` (día +
 * disciplina + zona + su orden en el día) y se queda SU día ANTES que
 * cualquier heurística: sin `claimedByPin` (dos sesiones fijadas el mismo día
 * se respetan, H4), sin «≤1 dura por día» entre disciplinas (decisión 10, H5),
 * sin tope de sesiones por día (decisión 11, H6), y dos largas del mismo
 * deporte son dos sesiones (decisión 14). Lo ÚNICO que se avisa es lo del
 * MISMO deporte a < `minRestDaysBetweenHard` (la fase 0b de siempre). Las
 * guardas que NO se relajan (DOCTRINA del juez, innegociable): días fuera de
 * `availableDays`, días sin piscina (`allowedDays`), víspera blindada y
 * transición suave — un pin exacto que choque CEDE al reparto con aviso, como
 * cualquier pin. Los bloques SIN mini semana (decisión 17) siguen con los
 * pines `long`/`hard` y TODAS las heurísticas de abajo (H1, H3, H8): por eso
 * ninguna se retira.
 *
 * Puro (sin DB, sin IA): fuente única, testeable, reusable en cliente/servidor.
 */

import { isHighIntensityZone, zoneNumber } from "@/lib/zones";
import {
  cabeEnDiaDeTransicionSuave,
  esActivacionDeVispera,
  TRANSICION_ZONA_MAX,
  VISPERA_MAX_SESIONES,
} from "./doctrina-dia-de-carrera";
import type { BaseFunction } from "./session-objective";

/** Una sesión a colocar: su disciplina y su zona OBJETIVO (serie principal). */
export interface PrescribedSession {
  discipline: string; // natacion | ciclismo | carrera | gimnasio | ...
  zone: string; // "Z1".."Z8"
  /** Sesión LARGA (rodaje/salida larga): prefiere finde (domingo). */
  isLong?: boolean;
  /** Etiqueta opcional (p.ej. "Base aeróbica", "Rodaje largo") para mostrar. */
  label?: string;
  /** Coordenada del catálogo (objetivo/función) — clave del entreno real. */
  objectiveCode?: string;
  /**
   * LA FUNCIÓN DE LA BASE (Z1/Z2), como parámetro del encargo. Ausente en las
   * zonas de calidad.
   *
   * Viaja SEPARADA de `objectiveCode` a propósito: la coordenada del catálogo
   * puede degradar (los códigos de base no existen en `objectives`), y cuando
   * degradaba se llevaba por delante la función — que es lo que distingue un
   * regenerativo de una salida larga. Ver `SessionObjective.baseFunction`.
   */
  baseFunction?: BaseFunction | null;
  /** Nivel del atleta (N1-N10) para la coordenada. */
  levelN?: number;
  /**
   * F1 · LESIÓN/MATERIAL (ficha del atleta): días permitidos para ESTA
   * sesión, subconjunto de `ScheduleConstraints.availableDays` — el caso real
   * es `EngineConstraints.poolDays` para natación (`build-week-schedule.ts`).
   * Ausente = cualquier día disponible del atleta, el comportamiento de
   * siempre. Si la intersección con `availableDays` queda vacía (o llena),
   * la sesión no se coloca — mismo canal `warnings` que el resto del
   * scheduler, nunca en silencio (ver `daysFor` más abajo).
   */
  allowedDays?: number[];
  /**
   * F6 · MINI SEMANA: la sesión tipo de la que sale esta sesión (su id), su
   * tipo y su carácter. Los pone `buildWeekSchedule` al casar la Foto con la
   * mini semana; el pin exacto la busca por este id. Ausentes = sesión de un
   * bloque sin mini semana (o una de más que la Foto trae a mano).
   */
  sesionTipoId?: string;
  tipo?: "suave" | "larga" | "series" | "tecnica" | "gym" | null;
  caracter?: "base" | "especifico" | null;
}

/** Pin `long`/`hard`: la semana tipo de la temporada (bloques sin mini semana). */
export interface DayPin {
  discipline: string;
  kind: "long" | "hard";
  dayOfWeek: number;
}

/**
 * Pin EXACTO: una sesión tipo de la mini semana del bloque (F6). Fija ESA
 * sesión —la de `sesionTipoId` si viene; si no, la primera sin fijar de esa
 * disciplina, zona y (si se dice) larga o no— en `dayOfWeek`, en la posición
 * `orden` del día. Ver la cabecera para lo que se relaja y lo que no.
 */
export interface ExactDayPin {
  discipline: string;
  kind: "exact";
  dayOfWeek: number;
  zone: string;
  orden?: number;
  isLong?: boolean;
  sesionTipoId?: string;
}

export interface ScheduleConstraints {
  /** Días entrenables (1=lunes .. 7=domingo). Por defecto los 7. */
  availableDays?: number[];
  /** Máx. sesiones por día (dobles). Por defecto 2. */
  maxSessionsPerDay?: number;
  /** Mín. días de separación entre sesiones DURAS (Z4+). Por defecto 2 (≈48h). */
  minRestDaysBetweenHard?: number;
  /**
   * Patrón semanal declarado por el coach (tabla `periodization_day_preferences`,
   * F1 autoría-directa-entrenador): "la larga de bici va el domingo", "la
   * calidad de carrera martes Y jueves". Cada pin RECLAMA su día ANTES que
   * cualquier heurística de las de abajo — `kind: "long"` fija LA sesión
   * LARGA (isLong) de esa disciplina; `kind: "hard"`
   * fija UNA de sus sesiones DURAS (Z4+) y una disciplina puede traer VARIOS
   * pins de calidad (multi-calidad, hasta 3 en el modelo de datos): las duras
   * de esa disciplina se colocan en los días clavados EN EL ORDEN del array.
   *
   * LARGA CON DOS DÍAS (19-oct-2026, `MAX_LONG_PINS_PER_DISCIPLINE`): el
   * entrenador puede marcar hasta 2 días de larga por disciplina «por si
   * acaso». El motor sigue generando UNA larga por disciplina y semana (su
   * volumen, `resolveLongSessionDuration`, es de una sola; partirla en dos
   * es una decisión de doctrina pendiente, docs/PENDIENTES.md). Cada pin toma
   * la SIGUIENTE larga sin fijar, así que con una sola larga gana el PRIMER
   * día marcado (por día de la semana) que esté libre: si el primero no cabe
   * (no disponible, reclamado, víspera…), pasa al segundo sin avisar de que
   * el primero falló, porque la larga acabó en un día marcado. Si hay dos
   * largas esa semana, cada una va a un día marcado. El pin sobrante no hace
   * nada (como un pin de calidad sin dura que fijar).
   * Si hay más duras que pines, las demás se empaquetan alrededor de TODOS
   * los días fijados respetando `minRestDaysBetweenHard`; si hay menos, se
   * usan los primeros pines que alcancen (los sobrantes no hacen nada).
   *
   * `discipline` es el CÓDIGO de texto (`disciplines.code`: natacion |
   * ciclismo | carrera…), igual que `PrescribedSession.discipline` —
   * este módulo es puro (sin DB) y no conoce `discipline_id`; el caller
   * (`assignCatalogWorkouts`) hace la conversión id→código con el mismo
   * mapa que ya usa para todo lo demás.
   *
   * Un pin que no puede honrarse (día fuera de `availableDays`, o disputado
   * por otro pin) CEDE a la heurística de siempre — nunca hace fallar el
   * reparto — y el conflicto se reporta en `warnings` (mismo canal que
   * cualquier otro ajuste del scheduler, nunca en silencio). Dos pines de
   * calidad de la MISMA disciplina a <`minRestDaysBetweenHard` días se
   * RESPETAN AMBOS (el pin explícito del coach gana a la heurística) pero
   * también se avisan — nunca en silencio. El ORDEN del array decide qué pin
   * gana un empate de día (primero-en-la-lista se lo queda); el caller debe
   * pasarlo en un orden determinista (ver `toPinnedDays`).
   */
  pinnedDays?: Array<DayPin | ExactDayPin>;
  /**
   * J1 · VÍSPERA DEL EVENTO OBJETIVO BLINDADA (`reserva-dia-de-carrera.ts`):
   * días (1..7) donde solo cabe UNA sesión de ACTIVACIÓN (Z1/Z2, no larga) —
   * el «soltar 20-30' o descanso» del veredicto del juez. Nada duro (Z3+) ni
   * ninguna larga puede aterrizar ahí, y el tope de sesiones de ese día baja a
   * `VISPERA_MAX_SESIONES` (doctrina-dia-de-carrera.ts).
   *
   * OJO: el DÍA DEL EVENTO no pasa por aquí — se quita de `availableDays`
   * aguas arriba (nunca es un hueco), que es el contrato de J1: los días
   * reservados no entran como asignables, no se filtran después. Esto cubre
   * solo la víspera, que sigue siendo un día entrenable pero acotado.
   *
   * Un pin del coach que caiga en un día blindado con una sesión que no sea
   * la activación CEDE a la heurística (con aviso, como cualquier otro pin
   * imposible): el blindaje de la víspera es innegociable del juez y gana al
   * patrón semanal genérico.
   */
  shieldedDays?: readonly number[];
  /**
   * DÍAS DE TRANSICIÓN SUAVE (`reserva-dia-de-carrera.ts`, `diasSoloSuaves`):
   * los días de transición de una carrera que el entrenador marcó «baja
   * volumen e intensidad». Nada por encima de `TRANSICION_ZONA_MAX` (Z2)
   * puede caer ahí; a diferencia de la víspera, ni baja el tope de sesiones
   * ni veta la larga. Mismo mecanismo que el blindaje: ESTRECHA los días de
   * cada sesión, nunca añade. Un pin del coach que choque cede con aviso.
   */
  softDays?: readonly number[];
}

export interface ScheduledDay {
  day: number; // 1..7
  sessions: PrescribedSession[];
}

export interface ScheduleResult {
  days: ScheduledDay[];
  warnings: string[];
}

/**
 * Una sesión es DURA cuando su zona objetivo es Z4 o superior.
 *
 * Lectura única en `@/lib/zones`. La copia local hacía
 * `replace(/[^0-9]/g, "")`, que CONCATENA los dígitos: `"Z1-Z2"` salía 12, y
 * `12 >= 4` daba **dura** a una sesión suave. Con eso el scheduler le exigía
 * días de descanso a dos rodajes fáciles y los contaba en
 * `twoHardSameDay`.
 */
export function isHardZone(zone: string): boolean {
  return isHighIntensityZone(zone);
}

/**
 * Etiqueta de zona para los AVISOS: `"Z4"`, y de un rango su extremo alto
 * (`"Z4-Z5"` → `"Z5"`, misma lectura que `isHardZone`).
 *
 * Los dos avisos de abajo componían la etiqueta con
 * `zone.replace(/[^0-9]/g, "")` — la MISMA lectura rota que este fichero
 * acababa de quitar de `isHardZone`, superviviente en el texto. Concatenaba los
 * dígitos: al coach se le decía «Bici Z12» de un `"Z1-Z2"` y «Carrera Z45» de
 * un `"Z4-Z5"`. Zonas que no existen, justo en la frase que le explica por qué
 * su semana no cuadra.
 */
function zoneLabel(zone: string): string {
  const n = zoneNumber(zone);
  return n != null ? `Z${n}` : zone;
}

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

/** Tope de sesiones por día por defecto — el mismo que usa `scheduleWeek`. */
export const DEFAULT_MAX_SESSIONS_PER_DAY = 2;
/** Días mínimos entre duras del MISMO sistema por defecto — el mismo que `scheduleWeek`. */
export const DEFAULT_MIN_REST_DAYS_BETWEEN_HARD = 2;

/** Una sesión YA COLOCADA en un día, para auditar el resultado FINAL. */
export interface PlacedSession {
  discipline: string;
  /** Zona de resistencia. Las de FUERZA no tienen: pasa `strength: true`. */
  zone: string;
  day: number;
  /** Sesión de gimnasio (sin zona). */
  strength?: boolean;
  /** Días permitidos para ESTA sesión (p.ej. días de piscina). */
  allowedDays?: readonly number[] | null;
  /**
   * F6 · la puso SU mini semana en ese día (pin exacto). Un día donde todo lo
   * que choca lo puso él no cuenta como regla rota: dos duras de deportes
   * distintos (decisión 10) ni más de `maxSessionsPerDay` (decisión 11). Lo
   * del MISMO deporte (dos duras el mismo día o a <48 h) se sigue contando.
   */
  fijadaPorLaMiniSemana?: boolean;
}

/** Recuento de reglas ROTAS en un reparto ya cerrado. */
export interface PlacementBreaches {
  /** Dos o más sesiones DURAS (Z4+) el mismo día. [HEURÍSTICA, ver cabecera] */
  twoHardSameDay: number;
  /** Días que superan el tope de sesiones/día. */
  overCapacity: number;
  /** Fuerza el mismo día que una dura de resistencia. [evidencia: Robineau 2016] */
  strengthWithHard: number;
  /** Duras de la MISMA disciplina a menos de `minRest` días. [evidencia: 48-72 h] */
  sameSystemTooClose: number;
  /** Sesiones fuera de sus días permitidos (piscina/material de la ficha). */
  outsideAllowedDays: number;
  /** Frases cortas, listas para un aviso al coach (las más útiles primero). */
  details: string[];
}

/**
 * AUDITA UN REPARTO YA CERRADO: cuántas veces se rompe cada regla de separación
 * en los días que de verdad se van a escribir en el calendario.
 *
 * Existe porque las reglas se DECIDÍAN en `scheduleWeek` pero se IMPONÍAN en
 * otra capa: cuando el scheduler se negaba a colocar una sesión, el reparto de
 * abajo (`assignDays`, assign-catalog-workouts.ts) la colocaba igual con una
 * rotación ciega que no miraba tope, ni días duros, ni días de piscina — y el
 * coach solo veía «en N semanas el reparto no pudo cumplir todas las reglas».
 * Medir sobre el RESULTADO, y no sobre la intención, es lo que convierte esa
 * frase en un hecho comprobable.
 *
 * Puro y determinista. No juzga: cuenta. Quien decide qué hacer con el
 * recuento (avisar, recolocar, mover de semana) es el llamador.
 */
export function countPlacementBreaches(
  placed: readonly PlacedSession[],
  constraints: { maxSessionsPerDay?: number; minRestDaysBetweenHard?: number } = {},
): PlacementBreaches {
  const maxPerDay = constraints.maxSessionsPerDay ?? DEFAULT_MAX_SESSIONS_PER_DAY;
  const minRest = constraints.minRestDaysBetweenHard ?? DEFAULT_MIN_REST_DAYS_BETWEEN_HARD;
  const out: PlacementBreaches = {
    twoHardSameDay: 0,
    overCapacity: 0,
    strengthWithHard: 0,
    sameSystemTooClose: 0,
    outsideAllowedDays: 0,
    details: [],
  };
  const isHard = (s: PlacedSession): boolean => s.strength !== true && isHardZone(s.zone);

  const byDay = new Map<number, PlacedSession[]>();
  for (const s of placed) {
    const arr = byDay.get(s.day);
    if (arr) arr.push(s);
    else byDay.set(s.day, [s]);
  }
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const its = byDay.get(day)!;
    const hards = its.filter(isHard);
    // F6: si todas las duras del día las puso él y son de deportes distintos,
    // lo que él junta, junto queda (decisión 10): no es una regla rota.
    const durasSuyasDeDeportesDistintos =
      hards.every((h) => h.fijadaPorLaMiniSemana === true) &&
      new Set(hards.map((h) => h.discipline)).size === hards.length;
    if (hards.length >= 2 && !durasSuyasDeDeportesDistintos) {
      out.twoHardSameDay += 1;
      out.details.push(
        `${DAY_NAMES[day - 1] ?? day}: ${hards.map((h) => `${h.discipline} ${h.zone}`).join(" + ")} (dos sesiones duras el mismo día)`,
      );
    }
    // F6: las sesiones del día que puso él no tienen tope (decisión 11).
    if (its.length > maxPerDay && !its.every((x) => x.fijadaPorLaMiniSemana === true)) {
      out.overCapacity += 1;
      out.details.push(
        `${DAY_NAMES[day - 1] ?? day}: ${its.length} sesiones en un día (tope ${maxPerDay})`,
      );
    }
    if (hards.length > 0 && its.some((x) => x.strength === true)) {
      out.strengthWithHard += 1;
      out.details.push(
        `${DAY_NAMES[day - 1] ?? day}: fuerza junto a ${hards.map((h) => `${h.discipline} ${h.zone}`).join(", ")} (interferencia fuerza+resistencia)`,
      );
    }
  }

  const hardDaysByDisc = new Map<string, number[]>();
  for (const s of placed) {
    if (!isHard(s)) continue;
    const arr = hardDaysByDisc.get(s.discipline);
    if (arr) arr.push(s.day);
    else hardDaysByDisc.set(s.discipline, [s.day]);
  }
  for (const disc of [...hardDaysByDisc.keys()].sort()) {
    const days = [...new Set(hardDaysByDisc.get(disc)!)].sort((a, b) => a - b);
    for (let i = 1; i < days.length; i++) {
      if (days[i]! - days[i - 1]! < minRest) {
        out.sameSystemTooClose += 1;
        out.details.push(
          `${disc}: duras en ${DAY_NAMES[days[i - 1]! - 1] ?? days[i - 1]} y ${DAY_NAMES[days[i]! - 1] ?? days[i]} (menos de ${minRest} días del mismo sistema)`,
        );
      }
    }
  }

  for (const s of placed) {
    if (s.allowedDays == null || s.allowedDays.length === 0) continue;
    if (s.allowedDays.includes(s.day)) continue;
    out.outsideAllowedDays += 1;
    out.details.push(
      `${s.discipline} ${s.zone} en ${DAY_NAMES[s.day - 1] ?? s.day}: fuera de los días permitidos en la ficha del atleta`,
    );
  }

  return out;
}

function hasCloseGap(daysAsc: number[], minGap: number): boolean {
  for (let i = 1; i < daysAsc.length; i++) {
    if (daysAsc[i]! - daysAsc[i - 1]! < minGap) return true;
  }
  return false;
}

/** Día MÁS CENTRADO de una lista ascendente (1ª dura sin anclas → patrón midweek,
 *  evita empezar la calidad en lunes o domingo). */
function centeredDay(daysAsc: number[]): number | null {
  if (daysAsc.length === 0) return null;
  return daysAsc[Math.floor((daysAsc.length - 1) / 2)]!;
}

/** Día de `free` que MAXIMIZA la distancia mínima a `anchors` (días ya ocupados
 *  por duras): reparte la calidad por la semana (ritmo global). Sin anclas, el
 *  central. */
function farthestFreeDay(free: number[], anchors: Set<number>): number | null {
  if (free.length === 0) return null;
  if (anchors.size === 0) return centeredDay(free);
  let best: number | null = null;
  let bestDist = -1;
  for (const d of free) {
    let md = Infinity;
    for (const a of anchors) md = Math.min(md, Math.abs(d - a));
    if (md > bestDist) {
      bestDist = md;
      best = d;
    }
  }
  return best;
}

/** Empaqueta hasta `k` duras de UNA disciplina en `daysAsc` (ascendente) al
 *  stride MÍNIMO `minGap` desde el primer día libre: todas ≥minGap entre sí y con
 *  el MENOR span posible, dejando el resto de días libres para las demás
 *  disciplinas (clave: que la 2ª disciplina no quede aplastada en el centro). Bici
 *  3 duras, minGap 2, días 1-5 → 1/3/5. Si no caben `k` con el hueco, devuelve las
 *  que sí (el resto quedará sin colocar → aviso, nunca <48h del mismo sistema). */
function stridePack(daysAsc: number[], k: number, minGap: number): number[] {
  if (k <= 0) return [];
  const out: number[] = [];
  let last = -Infinity;
  for (const d of daysAsc) {
    if (out.length >= k) break;
    if (d - last >= minGap) {
      out.push(d);
      last = d;
    }
  }
  return out;
}

/** Nombres de día para los avisos de conflicto de pin (índice 0 = lunes). */
const DAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/**
 * Coloca `k` días para una disciplina que YA tiene una o VARIAS ANCLAS fijas
 * (sus pines de calidad, fase 0 de `scheduleWeek`): en cada paso elige, de
 * `free`, el día que MAXIMIZA la distancia mínima a las anclas y a los ya
 * elegidos en esta misma llamada — generaliza `farthestFreeDay` (que ya hace
 * esto para 1 dura sin ancla previa) a VARIAS duras alrededor de días fijos,
 * en vez de empaquetar al stride mínimo desde el primer día libre
 * (`stridePack`, que no sabe de anclas). Greedy, no óptimo global; el chequeo
 * de `hasCloseGap` en el llamador (que incluye las anclas) sigue siendo la
 * red de seguridad si aun así queda algún par a <minRest — mismo aviso que
 * sin pin.
 */
function packAroundAnchors(free: number[], k: number, anchors: readonly number[]): number[] {
  const out: number[] = [];
  const used = new Set<number>(anchors);
  for (let i = 0; i < k; i++) {
    const remaining = free.filter((d) => !used.has(d));
    const pick = farthestFreeDay(remaining, used);
    if (pick == null) break;
    out.push(pick);
    used.add(pick);
  }
  return out;
}

/**
 * Coloca las sesiones de la semana en días respetando las reglas de entrenador.
 * Coloca primero las DURAS (espaciadas, ≤1/día), luego rellena las fáciles.
 */
export function scheduleWeek(
  sessions: PrescribedSession[],
  constraints: ScheduleConstraints = {},
): ScheduleResult {
  const availableDays = (constraints.availableDays ?? ALL_DAYS)
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b);
  const maxPerDay = constraints.maxSessionsPerDay ?? DEFAULT_MAX_SESSIONS_PER_DAY;
  const minRest = constraints.minRestDaysBetweenHard ?? DEFAULT_MIN_REST_DAYS_BETWEEN_HARD;
  const warnings: string[] = [];

  // J1 · VÍSPERA BLINDADA (ver ScheduleConstraints.shieldedDays). Acotada a
  // los días entrenables: un día blindado que el atleta ni tiene no cambia
  // nada. Sin blindaje (el caso de siempre) el set queda vacío y TODO el
  // comportamiento de esta función es bit a bit el previo.
  const shielded = new Set(
    (constraints.shieldedDays ?? []).filter((d) => availableDays.includes(d)),
  );
  // DÍAS DE TRANSICIÓN SUAVE (ver ScheduleConstraints.softDays): mismo
  // criterio de acotar a los días entrenables. Vacío = todo como siempre.
  const soft = new Set((constraints.softDays ?? []).filter((d) => availableDays.includes(d)));
  /** Tope de sesiones de UN día: el general, salvo en la víspera blindada
   *  (una activación o nada — `VISPERA_MAX_SESIONES`, doctrina). */
  const capFor = (day: number): number =>
    shielded.has(day) ? Math.min(maxPerDay, VISPERA_MAX_SESIONES) : maxPerDay;

  /**
   * Días candidatos para UNA sesión: su `allowedDays` (si trae) acotado a los
   * días entrenables del atleta — nunca al revés, así que `allowedDays` solo
   * puede ESTRECHAR el resultado, jamás añadir un día que el atleta no tenga.
   * Sin `allowedDays`, es exactamente `availableDays` (comportamiento actual).
   * Y con VÍSPERA BLINDADA (J1), toda sesión que no sea la activación (Z3+ o
   * larga) pierde además esos días — mismo mecanismo de estrechar, nunca
   * añadir.
   */
  const daysFor = (s: PrescribedSession): number[] => {
    const base = s.allowedDays
      ? availableDays.filter((d) => s.allowedDays!.includes(d))
      : availableDays;
    const sinVispera =
      shielded.size === 0 || esActivacionDeVispera(s.zone, s.isLong === true)
        ? base
        : base.filter((d) => !shielded.has(d));
    if (soft.size === 0 || cabeEnDiaDeTransicionSuave(s.zone)) return sinVispera;
    return sinVispera.filter((d) => !soft.has(d));
  };

  const byDay = new Map<number, PrescribedSession[]>();
  const hardDay = new Set<number>();
  for (const d of availableDays) byDay.set(d, []);

  if (availableDays.length === 0) {
    return { days: [], warnings: ["No hay días disponibles para entrenar."] };
  }

  const hard = sessions.filter((s) => isHardZone(s.zone));
  const easy = sessions.filter((s) => !isHardZone(s.zone));
  const longs = easy.filter((s) => s.isLong);
  const normals = easy.filter((s) => !s.isLong);

  const dist = (day: number, disc: string): number => {
    const sameDays = availableDays.filter((d) => byDay.get(d)!.some((x) => x.discipline === disc));
    if (sameDays.length === 0) return 99;
    return Math.min(...sameDays.map((d) => Math.abs(d - day)));
  };
  const weekendScore = (day: number): number => (day === 7 ? 2 : day === 6 ? 1 : 0);

  const longDay = new Set<number>();

  // 0. PATRÓN SEMANAL DEL COACH (pinnedDays, periodization_day_preferences):
  //    reclaman su día ANTES que cualquier heurística. Se procesan en el
  //    orden dado; el primer pin que reclama un día se lo queda — un pin
  //    posterior que choque (mismo día ya reclamado por OTRO pin, o día
  //    fuera de `availableDays`) CEDE a la heurística de siempre (fases 1/2
  //    de abajo) y el choque se reporta en `warnings` (mismo canal que
  //    cualquier otro ajuste del scheduler — nunca en silencio).
  //    `claimedByPin` unifica largas y duras porque el invariante "una larga
  //    y una dura nunca comparten día" (ver fase 2, `midweekDays`) debe
  //    cumplirse también cuando el día lo puso un pin, no solo cuando lo
  //    eligió la heurística.
  const pinnedSessions = new Set<PrescribedSession>();
  // MULTI-CALIDAD: una disciplina puede clavar VARIOS días de calidad; se
  // acumulan como LISTA de anclas (en el orden de los pines) y la fase 2
  // empaqueta las duras restantes alrededor de TODAS.
  const pinnedHardAnchors = new Map<string, number[]>();
  const claimedByPin = new Set<number>();
  // Pines de LARGA que no cupieron: su aviso se decide al final (si otro pin de
  // larga de la misma disciplina colocó la larga, el que falló era un día de
  // reserva y no hay nada que avisar).
  const largasQueNoCupieron: Array<{ discipline: string; aviso: string }> = [];

  // 0-EXACTO. LA MINI SEMANA (ver la cabecera): cada sesión tipo a SU día, en
  // SU orden. Sin `claimedByPin`, sin tope de sesiones por día y sin «≤1 dura
  // por día» — lo que él junta, junto queda (H4, H5, H6). Solo las guardas
  // innegociables lo hacen ceder, con aviso.
  const exactOrder = new Map<PrescribedSession, number>();
  const exactDays = new Set<number>();
  const pinsExactos = (constraints.pinnedDays ?? []).filter((p): p is ExactDayPin => p.kind === "exact");
  for (const pin of pinsExactos) {
    const target = sessions.find(
      (s) =>
        !pinnedSessions.has(s) &&
        (pin.sesionTipoId != null
          ? s.sesionTipoId === pin.sesionTipoId
          : s.discipline === pin.discipline &&
            s.zone === pin.zone &&
            (pin.isLong == null || (s.isLong === true) === pin.isLong)),
    );
    if (!target) continue; // La Foto de esta semana no trae esa sesión: nada que fijar.
    const day = pin.dayOfWeek;
    const dayInRange = Number.isInteger(day) && day >= 1 && day <= 7;
    const allowedForTarget = target.allowedDays == null || target.allowedDays.includes(day);
    // La víspera blindada sigue siendo UNA activación: ni otra cosa ni dos.
    const allowedForShield =
      !shielded.has(day) ||
      (esActivacionDeVispera(target.zone, target.isLong === true) &&
        (byDay.get(day)?.length ?? 0) < capFor(day));
    const allowedForSoft = !soft.has(day) || cabeEnDiaDeTransicionSuave(target.zone);
    if (!(dayInRange && availableDays.includes(day) && allowedForTarget && allowedForShield && allowedForSoft)) {
      const razon =
        !dayInRange || !availableDays.includes(day)
          ? "ese día no está entre los disponibles del atleta"
          : !allowedForTarget
            ? "ese día no está entre los días permitidos para esa disciplina en la ficha del atleta (p.ej. días con piscina)"
            : !allowedForShield
              ? "ese día es la víspera del evento objetivo del plan y está blindado: solo cabe una activación corta en Z1/Z2"
              : `ese día es de transición de una carrera que marcaste «baja volumen e intensidad»: nada por encima de Z${TRANSICION_ZONA_MAX}`;
      warnings.push(
        `No se pudo poner el ${DAY_NAMES[day - 1] ?? day} la sesión de ${pin.discipline} ${zoneLabel(target.zone)} de la mini semana del bloque: ${razon}. Se coloca con el reparto automático.`,
      );
      continue;
    }
    byDay.get(day)!.push(target);
    pinnedSessions.add(target);
    exactOrder.set(target, pin.orden ?? 0);
    exactDays.add(day);
    if (target.isLong) longDay.add(day);
    if (isHardZone(target.zone)) {
      hardDay.add(day);
      const anchors = pinnedHardAnchors.get(target.discipline);
      if (anchors) anchors.push(day);
      else pinnedHardAnchors.set(target.discipline, [day]);
    }
  }
  // Lo que la Foto trae DE MÁS sobre la mini semana (una celda editada a mano)
  // va con la heurística de siempre, pero sin pisar sus días con otra larga ni
  // con otra dura (las fáciles sí pueden compartir día, como hoy).
  for (const d of exactDays) claimedByPin.add(d);

  for (const pin of constraints.pinnedDays ?? []) {
    if (pin.kind === "exact") continue;
    const pool = pin.kind === "long" ? longs : hard;
    // Multi-pin: cada pin de calidad toma la SIGUIENTE dura sin fijar de su
    // disciplina — así "martes y jueves" coloca la 1ª dura el martes y la 2ª
    // el jueves. Si hay menos duras que pines, los sobrantes no hacen nada.
    const target = pool.find((s) => s.discipline === pin.discipline && !pinnedSessions.has(s));
    if (!target) continue; // Esta semana no tiene sesión de ese tipo/disciplina: nada que fijar.
    const day = pin.dayOfWeek;
    const dayInRange = Number.isInteger(day) && day >= 1 && day <= 7;
    // El pin tampoco puede saltarse los días PERMITIDOS de ESA sesión
    // (`allowedDays`: los días de piscina de la ficha para natación). Antes
    // esta comprobación no existía y el pin GANABA EN SILENCIO: un día de
    // calidad de nado clavado en un día sin piscina se colocaba igual, sin
    // aviso, y ni el filtro de días de la fase 2 podía verlo (los pines nunca
    // pasan por allí). Ahora el pin CEDE a la heurística —que sí respeta
    // `allowedDays`— y el choque se reporta como cualquier otro.
    const allowedForTarget = target.allowedDays == null || target.allowedDays.includes(day);
    // J1: un pin sobre la víspera blindada solo se honra si la sesión fijada
    // es la activación (Z1/Z2 no larga) — el blindaje del juez gana al patrón
    // semanal genérico del coach, y el pin cede con aviso como cualquier otro.
    const allowedForShield =
      !shielded.has(day) || esActivacionDeVispera(target.zone, target.isLong === true);
    const allowedForSoft = !soft.has(day) || cabeEnDiaDeTransicionSuave(target.zone);
    const free =
      dayInRange &&
      availableDays.includes(day) &&
      allowedForTarget &&
      allowedForShield &&
      allowedForSoft &&
      !claimedByPin.has(day) &&
      (byDay.get(day)?.length ?? 0) < capFor(day);
    if (!free) {
      const razon =
        !dayInRange || !availableDays.includes(day)
          ? "ese día no está entre los disponibles del atleta"
          : !allowedForTarget
            ? "ese día no está entre los días permitidos para esa disciplina en la ficha del atleta (p.ej. días con piscina)"
            : !allowedForShield
              ? "ese día es la víspera del evento objetivo del plan y está blindado: solo cabe una activación corta en Z1/Z2"
              : !allowedForSoft
                ? `ese día es de transición de una carrera que marcaste «baja volumen e intensidad»: nada por encima de Z${TRANSICION_ZONA_MAX}`
                : "el día ya está reclamado por otra sesión fijada del patrón semanal";
      const tipo = pin.kind === "long" ? "la sesión larga" : "la sesión de calidad";
      const aviso = `No se pudo fijar el día ${DAY_NAMES[day - 1] ?? day} para ${tipo} de ${pin.discipline} (patrón semanal del coach): ${razon}. Se coloca con el reparto automático.`;
      if (pin.kind === "long") largasQueNoCupieron.push({ discipline: pin.discipline, aviso });
      else warnings.push(aviso);
      continue;
    }
    byDay.get(day)!.push(target);
    claimedByPin.add(day);
    pinnedSessions.add(target);
    if (pin.kind === "long") {
      longDay.add(day);
    } else {
      hardDay.add(day);
      const anchors = pinnedHardAnchors.get(pin.discipline);
      if (anchors) anchors.push(day);
      else pinnedHardAnchors.set(pin.discipline, [day]);
    }
  }

  for (const f of largasQueNoCupieron) {
    const sigueSinFijar = longs.some((l) => l.discipline === f.discipline && !pinnedSessions.has(l));
    if (sigueSinFijar) warnings.push(f.aviso);
  }

  // 0b. Recuperación entre PINES de la misma disciplina: dos días clavados a
  //     <minRest se RESPETAN AMBOS (el pin explícito del coach gana a la
  //     heurística) pero se avisan — nunca en silencio. Se recuerda qué
  //     disciplinas ya avisaron aquí para que la fase 2 no duplique el aviso.
  const pinProximityWarned = new Set<string>();
  for (const [disc, anchors] of pinnedHardAnchors) {
    if (anchors.length < 2) continue;
    const sorted = [...anchors].sort((a, b) => a - b);
    if (hasCloseGap(sorted, minRest)) {
      pinProximityWarned.add(disc);
      warnings.push(
        `Los días fijados de calidad de ${disc} (patrón semanal del coach: ${sorted
          .map((d) => DAY_NAMES[d - 1] ?? String(d))
          .join(" y ")}) quedan a <${minRest} días entre sí. Se respetan igualmente — el pin del coach manda —, pero la recuperación del mismo sistema queda justa.`,
      );
    }
  }

  // 1. LARGAS primero — reclaman el FINDE. ≤1 larga por día: NUNCA la salida
  //    larga de bici y el rodaje largo de carrera el mismo día (cada una es un
  //    pico de volumen; juntas son imposibles). Cada una a un día distinto.
  //    Las YA fijadas por un pin (fase 0) se saltan aquí.
  for (const s of longs) {
    if (pinnedSessions.has(s)) continue;
    const free = daysFor(s).filter(
      (d) => byDay.get(d)!.length < capFor(d) && !longDay.has(d) && !claimedByPin.has(d),
    );
    if (free.length === 0) {
      warnings.push(
        `No cabe la sesión larga de ${s.discipline} sin juntarla con otra larga. Añade un día de finde o reduce las largas.`,
      );
      continue;
    }
    // Finde primero (domingo, luego sábado), después el día más tardío libre.
    free.sort((a, b) => weekendScore(b) - weekendScore(a) || b - a);
    const day = free[0]!;
    byDay.get(day)!.push(s);
    longDay.add(day);
  }

  // 2. DURAS: POR DISCIPLINA (la de MÁS duras primero, la más difícil de
  //    espaciar), a los días ENTRE SEMANA (excluye las largas, que reclaman el
  //    finde) MÁXIMAMENTE separados. ≤1 dura/día global (usedHardDays). Repartir
  //    por disciplina — en vez de elegir días globales y asignarlos en bloque —
  //    garantiza que dos duras del MISMO sistema queden ≥minRest siempre que la
  //    agenda dé (P1 it15: ciclismo Z4/Z5/Z6 en días contiguos; duatlón it16: 3
  //    duras de una disciplina que la selección global amontonaba en 2/3/4/5 en
  //    vez de 1/3/5). El <48h prohibido es del mismo sistema (cabecera); dos
  //    duras de distinta disciplina contiguas son defendibles.
  // J1: la víspera blindada tampoco es día de dura — TODAS las duras son Z4+
  // (por definición de `hard`), así que ninguna es la activación permitida.
  // Y los días de transición suave: ninguna dura (Z4+) cabe por debajo de Z2.
  const midweekDays = availableDays.filter((d) => !longDay.has(d) && !shielded.has(d) && !soft.has(d));
  const hardByDisc = new Map<string, PrescribedSession[]>();
  for (const s of hard) {
    if (pinnedSessions.has(s)) continue; // Ya colocada por un pin (fase 0).
    const q = hardByDisc.get(s.discipline);
    if (q) q.push(s);
    else hardByDisc.set(s.discipline, [s]);
  }
  // Más duras primero → la disciplina más constreñida reclama los días bien
  // espaciados antes de que las demás ocupen huecos. Determinista (empate por
  // orden de aparición: Map preserva inserción).
  const discByLoad = [...hardByDisc.entries()].sort((a, b) => b[1].length - a[1].length);
  // Pre-sembrado con los días que YA reclamó un pin (largas o duras, fase 0):
  // ninguna dura SIN pin puede aterrizar ahí, sea de la disciplina que sea.
  const usedHardDays = new Set<number>(claimedByPin);
  const unplacedHard: PrescribedSession[] = [];
  const tightDiscs: string[] = [];
  for (const [disc, discHard] of discByLoad) {
    // `allowedDays` (poolDays de la ficha) es uniforme dentro de una
    // disciplina — build-week-schedule.ts lo pone igual en TODAS las
    // sesiones de natación de la semana — así que basta mirar la primera.
    // (El caso "un pin cae fuera de este pool" ya NO llega hasta aquí: la
    // fase 0 comprueba `allowedDays` antes de honrar el pin y, si no encaja,
    // el pin cede a esta heurística y se avisa. Antes ese pin ganaba en
    // silencio.)
    const groupAllowedDays = discHard[0]?.allowedDays
      ? midweekDays.filter((d) => discHard[0]!.allowedDays!.includes(d))
      : midweekDays;
    const free = groupAllowedDays.filter((d) => !usedHardDays.has(d)).sort((a, b) => a - b);
    // Con ANCLAS (pines de calidad de ESTA disciplina, fase 0 — puede haber
    // varias, multi-calidad): el resto se EMPAQUETA ALREDEDOR maximizando
    // distancia a todas las anclas y entre sí (packAroundAnchors). Sin ancla,
    // el criterio de siempre: 1 dura → el día libre MÁS LEJOS de las duras ya
    // puestas (reparto global, ritmo); ≥2 → empaquetado al stride mínimo
    // (≥minRest, menor span → deja huecos para las demás disciplinas).
    const anchors = pinnedHardAnchors.get(disc);
    const picks =
      anchors != null && anchors.length > 0
        ? packAroundAnchors(free, discHard.length, anchors)
        : discHard.length === 1
          ? [farthestFreeDay(free, usedHardDays)].filter((d): d is number => d != null)
          : stridePack(free, discHard.length, minRest);
    // La comprobación de "tight" incluye las anclas: un pin no es una
    // excepción a la regla de recuperación, así que si el empaquetado no logra
    // ≥minRest a su alrededor, el aviso debe dispararse igual que sin pin.
    // (Si el problema estaba YA entre los propios pines, la fase 0b avisó — no
    // se duplica aquí.)
    const gapCheckDays = anchors != null ? [...anchors, ...picks] : picks;
    if (
      !pinProximityWarned.has(disc) &&
      gapCheckDays.length >= 2 &&
      hasCloseGap([...gapCheckDays].sort((a, b) => a - b), minRest)
    ) {
      tightDiscs.push(disc);
    }
    discHard.forEach((s, i) => {
      const day = picks[i];
      if (day == null) {
        unplacedHard.push(s);
        return;
      }
      byDay.get(day)!.push(s);
      hardDay.add(day);
      usedHardDays.add(day);
    });
  }
  if (unplacedHard.length > 0) {
    warnings.push(
      `${unplacedHard.length} sesión(es) dura(s) (Z4+) no caben sin poner dos duras el mismo día en los ${midweekDays.length} días entre semana disponibles. Reduce las duras, añade días o baja alguna a Z3. Sin colocar: ${unplacedHard
        .map((s) => `${s.discipline} ${zoneLabel(s.zone)}`)
        .join(", ")}.`,
    );
  } else if (tightDiscs.length > 0) {
    // Solo avisa si dos duras del MISMO sistema quedan a <minRest (la regla real
    // — cabecera). Cross-disciplina contiguas NO generan aviso.
    warnings.push(
      `Duras de ${tightDiscs.join(", ")} quedan a <${minRest} días entre sí (recuperación justa del mismo sistema). Reduce las duras de esa disciplina o añade días.`,
    );
  }

  // 3. FÁCILES: repartir CADA disciplina en días no consecutivos (que el nado
  //    caiga L-X-V y no L-M-X). Score: (a) día más vacío; (b) más lejos de la
  //    misma disciplina.

  // 2b. FÁCILES: repartir CADA disciplina en días no consecutivos (nado L-X-V,
  //     no L-M-X). Score: (a) día más vacío; (b) más lejos de la misma disciplina.
  for (const s of normals) {
    if (pinnedSessions.has(s)) continue; // Ya colocada por un pin exacto (fase 0-exacto).
    const dayPool = daysFor(s);
    // `capFor`: en la víspera blindada solo cabe UNA sesión (la activación) —
    // el resto de días conserva el tope general de siempre.
    const candidates = dayPool.filter((d) => byDay.get(d)!.length < capFor(d));
    if (candidates.length === 0) {
      // Dos motivos distintos, dos mensajes distintos: sin días PERMITIDOS
      // (p.ej. ningún día de piscina de la ficha coincide con lo que queda
      // libre) no es lo mismo que "está todo lleno" — el primero apunta a la
      // ficha del atleta, el segundo a añadir un día de entreno.
      const reason =
        dayPool.length === 0
          ? "no tiene ningún día permitido disponible (restricción de días de la ficha del atleta)"
          : `todos los días llenos (máx. ${maxPerDay}/día)`;
      warnings.push(
        `No cabe una sesión de ${s.discipline} (${zoneLabel(s.zone)}): ${reason}.`,
      );
      continue;
    }
    candidates.sort((a, b) => {
      const load = byDay.get(a)!.length - byDay.get(b)!.length;
      if (load !== 0) return load;
      const d = dist(b, s.discipline) - dist(a, s.discipline);
      if (d !== 0) return d;
      return a - b;
    });
    byDay.get(candidates[0]!)!.push(s);
  }

  const days: ScheduledDay[] = availableDays.map((d) => ({
    day: d,
    // Dentro del día: lo de la mini semana primero y EN SU ORDEN (el suyo,
    // H4); después, la dura primero (en fresco), luego las fáciles. Sin pines
    // exactos es exactamente el orden de siempre.
    sessions: [...byDay.get(d)!].sort(
      (a, b) =>
        Number(!exactOrder.has(a)) - Number(!exactOrder.has(b)) ||
        (exactOrder.get(a) ?? 0) - (exactOrder.get(b) ?? 0) ||
        Number(isHardZone(b.zone)) - Number(isHardZone(a.zone)),
    ),
  }));

  return { days, warnings };
}
