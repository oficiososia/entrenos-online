/**
 * LA CURVA DE POTENCIA DE UN RANGO DE DÍAS — de las actividades ya leídas (y
 * fundidas) a la curva MMP de un periodo, con cuántas salidas de ciclismo hubo
 * y cuántas traían potencia. Esas dos cifras son las que separan «no salió en
 * bici» de «salió, pero sin potenciómetro»; el error de lectura lo separa quien
 * lee (`fetchAthleteMmp`, `lib/strava/coach-queries.ts`).
 *
 * La MMP sale de los streams de vatios de cada actividad (`computeMmp`,
 * `mmp.ts`); las de TrainingPeaks no traen streams y cuentan como salida sin
 * potencia.
 *
 * Puro. Lo llama `lib/strava/coach-queries.ts`.
 */
import type { Actividad } from "@/lib/actividades/fusion";
import { sportToDiscipline } from "./discipline";
import { computeMmp, type MmpPoint, type MmpStreamInput } from "./mmp";

export interface CurvaDePotencia {
  puntos: MmpPoint[];
  /** Salidas de ciclismo del rango. */
  salidas: number;
  /** De ellas, las que traen potencia registrada (stream de vatios). */
  conPotencia: number;
  /** Día (`AAAA-MM-DD`) de la primera salida con potencia del rango, o `null`. */
  primera: string | null;
}

/** Los streams de vatios utilizables (con algún vatio) de unas actividades. */
export function toMmpInputs(actividades: readonly Actividad[]): MmpStreamInput[] {
  const out: MmpStreamInput[] = [];
  for (const a of actividades) {
    const s = a.detalle?.streams;
    if (!s || !Array.isArray(s.watts) || s.watts.length === 0) continue;
    if (!Number.isFinite(s.bucket_s) || s.bucket_s <= 0) continue;
    if (!s.watts.some((w) => Number.isFinite(w) && w > 0)) continue;
    out.push({
      activity_id: a.id,
      start_date_local: a.start_date_local,
      bucket_s: s.bucket_s,
      watts: s.watts,
    });
  }
  return out;
}

/** La curva de las salidas de ciclismo cuyo día cae en `[desde, hasta]` (`desde` null = sin límite). */
export function curvaDelRango(
  actividades: readonly Actividad[],
  desde: string | null,
  hasta: string,
): CurvaDePotencia {
  const salidas = actividades.filter((a) => {
    if (sportToDiscipline(a.sport_type) !== "ciclismo") return false;
    const dia = a.start_date_local.slice(0, 10);
    return (desde == null || dia >= desde) && dia <= hasta;
  });
  const entradas = toMmpInputs(salidas);
  let primera: string | null = null;
  for (const e of entradas) {
    const dia = e.start_date_local.slice(0, 10);
    if (primera == null || dia < primera) primera = dia;
  }
  return {
    puntos: computeMmp(entradas),
    salidas: salidas.length,
    conPotencia: entradas.length,
    primera,
  };
}

/**
 * Lo que devuelve la lectura de la curva (`fetchAthleteMmp`): un fallo de
 * lectura es `ok: false`, nunca una curva vacía.
 */
export type LecturaCurvaDePotencia =
  | { ok: true; actual: CurvaDePotencia; anterior: CurvaDePotencia | null }
  | { ok: false; error: string };
