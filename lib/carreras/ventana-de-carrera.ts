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
 *   · Carreras INTERMEDIAS dentro del plan (la liga): `factorDeHorasDeLaSemana`
 *     recorta las horas de la semana por los días de afinamiento y de
 *     transición que caen en ella (lo usa la siembra de volumen). Así una
 *     liga A con 4 días de afinado y 0 de transición no se come la semana de
 *     carga siguiente, y una con los 7+7 por defecto sí lo dice.
 */

import { computeEventWindow, type EventDistance, type EventPriority } from "@/lib/planning/event-windows";
import { shiftIso } from "@/lib/periodization/utils";

export type OrigenDeDias = "participacion" | "carrera" | "prioridad";

export interface DiasDeVentana {
  dias: number;
  origen: OrigenDeDias;
}

export interface VentanaDeCarrera {
  afinamiento: DiasDeVentana;
  transicion: DiasDeVentana;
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
  /** Los de la carrera (embebidos al leer). */
  carreras?: { dias_afinamiento?: number | null; dias_transicion?: number | null } | null;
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
    // El recorte es el de su prioridad: una C no recorta aunque se le pongan
    // días (train-through); el número se enseña igual. Para que recorte, B.
    reduccion: def.reduccion,
  };
}

/** «7 días · por defecto (A)» / «4 días · fijado en la carrera» / «… · solo para este atleta». */
export function textoDeDias(d: DiasDeVentana): string {
  const n = `${d.dias} ${d.dias === 1 ? "día" : "días"}`;
  if (d.origen === "participacion") return `${n} · solo para este participante`;
  if (d.origen === "carrera") return `${n} · fijado en la carrera`;
  return `${n} · por defecto`;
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
 * Lo que las carreras INTERMEDIAS hacen a una semana (lunes `weekStart`): cada
 * día de afinamiento o de transición que cae en ella quita `reduccion / 7` de
 * sus horas. El día de la carrera no cuenta (lo reserva
 * `reserva-dia-de-carrera.ts`). La carrera objetivo del plan se excluye: su
 * afinamiento y su transición son bloques del macro, no recortes. PURA.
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
    let a = 0;
    for (let k = 1; k <= c.ventana.afinamiento.dias; k++) {
      const d = shiftIso(c.event_date, -k);
      if (d >= weekStart && d <= fin) a++;
    }
    let t = 0;
    for (let k = 1; k <= c.ventana.transicion.dias; k++) {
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
