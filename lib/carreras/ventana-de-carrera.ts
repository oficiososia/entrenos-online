/**
 * ventana-de-carrera.ts — Los días de AFINAMIENTO (antes) y de TRANSICIÓN
 * (después) que cuentan para una carrera de un atleta, y lo que esos días le
 * hacen a sus semanas. Puro: sin BD, sin reloj.
 *
 * ── LA REGLA (decisión del dueño, 14-oct-2026) ──────────────────────────────
 * «Con tantas A seguidas (la liga cada 3-4 semanas), lo decido carrera a
 * carrera.» El valor que cuenta, por orden:
 *   1. el de SU participación (va con otra intención que el resto);
 *   2. el de la CARRERA (lo que el entrenador fijó en el calendario);
 *   3. el DEFECTO por prioridad y distancia — `computeEventWindow`
 *      (lib/planning/event-windows.ts), la tabla de siempre del motor:
 *      A sprint 7+7, A olímpico 7+14, B 3+3, C 0+0…
 * El origen viaja con el valor (nada oculto): la pantalla dice «7 días · por
 * defecto (A, sprint)» o «4 días · fijado en la carrera».
 *
 * ── LO QUE EL MOTOR HACE CON ELLOS ──────────────────────────────────────────
 *   · Carrera OBJETIVO del plan: el afinamiento fija las semanas del bloque de
 *     descarga (`taperWeeksForEvent` con `taper_days`) y la transición las de
 *     la cola posterior (`buildAnchoredMacro`), si el entrenador los fijó; sin
 *     fijar, lo de siempre.
 *   · Carreras INTERMEDIAS dentro del plan (la liga): `efectoDeCarrerasEnLaSemana`
 *     recorta las horas de la semana por los días de afinamiento y de
 *     transición que caen en ella (lo usa la siembra de volumen) — **SOLO los
 *     días que el entrenador FIJÓ** (en la carrera o en la participación).
 *     «Solo si fijo los días» (el dueño, 14-oct-2026): una intermedia sin días
 *     fijados deja su semana como está; el defecto por prioridad es solo para
 *     la carrera objetivo. Afinamiento y transición cuentan por separado: fijar
 *     4 de afinamiento y dejar la transición sin tocar recorta 4 días, no 4+7.
 *
 * ── QUÉ HACEN LOS DÍAS DE TRANSICIÓN (`tipo_transicion`) ────────────────────
 * «Que lo diga el entrenador» (el dueño, 14-oct-2026). Por carrera y, como
 * excepción, por participación — mismo orden que los días:
 *   · `volumen` (y null, el defecto): solo baja el volumen — lo de siempre;
 *   · `volumen_e_intensidad`: además, nada por encima de Z2 esos días. Lo
 *     impone el reparto de días (`diasDeTransicionSuave` →
 *     `reserva-dia-de-carrera.ts` → `softDays` del scheduler), con el tope de
 *     zona de `doctrina-dia-de-carrera.ts` (`TRANSICION_ZONA_MAX`).
 */

import { computeEventWindow, type EventDistance, type EventPriority } from "@/lib/planning/event-windows";
import { shiftIso } from "@/lib/periodization/utils";

export type OrigenDeDias = "participacion" | "carrera" | "prioridad";

export interface DiasDeVentana {
  dias: number;
  origen: OrigenDeDias;
}

/** Qué hacen los días de transición. */
export type TipoTransicion = "volumen" | "volumen_e_intensidad";

export const TIPOS_DE_TRANSICION: readonly TipoTransicion[] = ["volumen", "volumen_e_intensidad"];

export function esTipoTransicion(v: unknown): v is TipoTransicion {
  return v === "volumen" || v === "volumen_e_intensidad";
}

/** Las palabras del entrenador para cada tipo (la tarjeta y la ficha). */
export const TEXTO_TIPO_TRANSICION: Record<TipoTransicion, string> = {
  volumen: "Solo baja el volumen",
  volumen_e_intensidad: "Baja volumen e intensidad (nada por encima de Z2)",
};

export interface TipoDeTransicion {
  tipo: TipoTransicion;
  origen: OrigenDeDias;
}

export interface VentanaDeCarrera {
  afinamiento: DiasDeVentana;
  transicion: DiasDeVentana;
  /** Qué hacen esos días de transición (origen «prioridad» = el defecto: solo volumen). */
  tipoTransicion: TipoDeTransicion;
  /** Fracción de volumen que se quita en esos días (0.5 A, 0.3 B, 0 C). */
  reduccion: number;
}

/** Lo que hace falta de una participación (con su carrera) para resolver. */
export interface FilaParaVentana {
  priority?: string | null;
  distance?: string | null;
  /** Excepción de la participación. */
  dias_afinamiento?: number | null;
  dias_transicion?: number | null;
  tipo_transicion?: string | null;
  /** Los de la carrera (embebidos al leer). */
  carreras?: {
    dias_afinamiento?: number | null;
    dias_transicion?: number | null;
    tipo_transicion?: string | null;
  } | null;
}

const DISTANCIAS: ReadonlySet<string> = new Set([
  "sprint", "olympic", "70.3", "ironman", "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
]);

function prioridad(p: string | null | undefined): EventPriority {
  return p === "A" || p === "B" ? p : "C";
}

function diasValidos(v: unknown, max: number): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

/** Los días por defecto (sin fijar) para una prioridad y una distancia. PURA. */
export function diasPorDefecto(priority: string | null | undefined, distance: string | null | undefined) {
  const w = computeEventWindow({
    priority: prioridad(priority),
    distance: (distance && DISTANCIAS.has(distance) ? distance : "custom") as EventDistance,
    athlete_age: null,
  });
  return { afinamiento: w.taper_days, transicion: w.recovery_days, reduccion: w.volume_reduction };
}

/** La ventana que cuenta para una participación. PURA. */
export function ventanaDeCarrera(f: FilaParaVentana): VentanaDeCarrera {
  const def = diasPorDefecto(f.priority, f.distance);
  const carrera = Array.isArray(f.carreras) ? f.carreras[0] : f.carreras;
  const elegir = (propio: unknown, deLaCarrera: unknown, defecto: number, max: number): DiasDeVentana => {
    const p = diasValidos(propio, max);
    if (p != null) return { dias: p, origen: "participacion" };
    const c = diasValidos(deLaCarrera, max);
    if (c != null) return { dias: c, origen: "carrera" };
    return { dias: defecto, origen: "prioridad" };
  };
  return {
    afinamiento: elegir(f.dias_afinamiento, carrera?.dias_afinamiento, def.afinamiento, 42),
    transicion: elegir(f.dias_transicion, carrera?.dias_transicion, def.transicion, 60),
    tipoTransicion: esTipoTransicion(f.tipo_transicion)
      ? { tipo: f.tipo_transicion, origen: "participacion" }
      : esTipoTransicion(carrera?.tipo_transicion)
        ? { tipo: carrera.tipo_transicion, origen: "carrera" }
        : { tipo: "volumen", origen: "prioridad" },
    // El recorte es el de su prioridad: una C no recorta aunque se le pongan
    // días (train-through); el número se enseña igual. Para que recorte, B.
    reduccion: def.reduccion,
  };
}

/**
 * Lo que significa el defecto desde el 14-oct-2026 (decisión 1 del dueño):
 * solo cuenta si la carrera es la FINAL del plan; en una intermedia, sin días
 * fijados, la semana queda como está. La pantalla lo dice con estas palabras.
 */
export const TEXTO_DEFECTO_SOLO_OBJETIVO = "solo si es la carrera final del plan; a mitad de plan, sin fijar, no recorta";

/** «7 días · por defecto (…)» / «4 días · fijado en la carrera» / «… · solo para este participante». */
export function textoDeDias(d: DiasDeVentana): string {
  const n = `${d.dias} ${d.dias === 1 ? "día" : "días"}`;
  if (d.origen === "participacion") return `${n} · solo para este participante`;
  if (d.origen === "carrera") return `${n} · fijado en la carrera`;
  return `${n} · por defecto (${TEXTO_DEFECTO_SOLO_OBJETIVO})`;
}

/**
 * Los días que CUENTAN de una carrera del plan. La objetivo: los de su
 * ventana, fijados o por defecto. Una intermedia: solo los FIJADOS (en la
 * carrera o en la participación) — sin fijar, 0 («solo si fijo los días»).
 * Afinamiento y transición, cada uno por su cuenta. PURA.
 */
export function diasQueCuentan(v: VentanaDeCarrera, esObjetivo: boolean): { afinamiento: number; transicion: number } {
  if (esObjetivo) return { afinamiento: v.afinamiento.dias, transicion: v.transicion.dias };
  return {
    afinamiento: v.afinamiento.origen === "prioridad" ? 0 : v.afinamiento.dias,
    transicion: v.transicion.origen === "prioridad" ? 0 : v.transicion.dias,
  };
}

/* -------------------------------------------------------------------------- */
/* Semanas: lo que los días de una carrera intermedia le quitan a cada semana   */
/* -------------------------------------------------------------------------- */

export interface CarreraEnElPlan {
  id?: string | null;
  event_date: string;
  ventana: VentanaDeCarrera;
}

/** Suelo del factor: una semana nunca baja de aquí por carreras (el resto lo hace la fase). */
export const FACTOR_MINIMO_POR_CARRERAS = 0.4;

export interface EfectoEnLaSemana {
  /** Multiplica las horas de la semana (1 = no la toca). */
  factor: number;
  diasAfinamiento: number;
  diasTransicion: number;
  /** Carreras que la tocan (para el porqué). */
  carreras: string[];
}

/**
 * Las FECHAS de transición en las que no cabe nada por encima de Z2: las de
 * una carrera con `tipo_transicion = volumen_e_intensidad`, con los días que
 * cuentan (`diasQueCuentan`: la objetivo, los suyos; una intermedia, solo los
 * fijados). Vacío con «solo volumen» (el defecto). PURA.
 */
export function diasDeTransicionSuave(c: CarreraEnElPlan, esObjetivo: boolean): string[] {
  if (c.ventana.tipoTransicion.tipo !== "volumen_e_intensidad") return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.event_date)) return [];
  const n = diasQueCuentan(c.ventana, esObjetivo).transicion;
  const out: string[] = [];
  for (let k = 1; k <= n; k++) out.push(shiftIso(c.event_date, k));
  return out;
}

/**
 * Lo que las carreras INTERMEDIAS hacen a una semana (lunes `weekStart`): cada
 * día de afinamiento o de transición FIJADO que cae en ella quita
 * `reduccion / 7` de sus horas (`diasQueCuentan`: sin fijar, nada). El día de
 * la carrera no cuenta (lo reserva `reserva-dia-de-carrera.ts`). La carrera
 * objetivo del plan se excluye: su afinamiento y su transición son bloques del
 * macro, no recortes. PURA.
 */
export function efectoDeCarrerasEnLaSemana(
  weekStart: string,
  carreras: readonly CarreraEnElPlan[],
  objetivoId: string | null,
): EfectoEnLaSemana {
  const fin = shiftIso(weekStart, 6);
  let quitar = 0;
  let diasAfinamiento = 0;
  let diasTransicion = 0;
  const toca: string[] = [];
  for (const c of carreras) {
    if (objetivoId != null && c.id === objetivoId) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.event_date)) continue;
    const cuentan = diasQueCuentan(c.ventana, false);
    let a = 0;
    for (let k = 1; k <= cuentan.afinamiento; k++) {
      const d = shiftIso(c.event_date, -k);
      if (d >= weekStart && d <= fin) a++;
    }
    let t = 0;
    for (let k = 1; k <= cuentan.transicion; k++) {
      const d = shiftIso(c.event_date, k);
      if (d >= weekStart && d <= fin) t++;
    }
    if (a + t === 0) continue;
    diasAfinamiento += a;
    diasTransicion += t;
    quitar += (c.ventana.reduccion * (a + t)) / 7;
    if (c.id) toca.push(c.id);
  }
  const factor = Math.max(FACTOR_MINIMO_POR_CARRERAS, Math.round((1 - quitar) * 1000) / 1000);
  return { factor: quitar > 0 ? factor : 1, diasAfinamiento, diasTransicion, carreras: toca };
}
