// ESPEJO de entrenos-atleta/lib/actividades/curva-de-potencia.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA CURVA DE POTENCIA DE UN RANGO DE DÍAS — de las actividades ya leídas (y
 * fundidas) a la curva MMP de un periodo, con cuántas salidas de ciclismo hubo
 * y cuántas traían potencia. Esas dos cifras son las que separan «no salió en
 * bici» de «salió, pero sin potenciómetro»; el error de lectura lo separa quien
 * lee (`fetchAthletePicos`, `lib/carga/coach-queries.ts`).
 *
 * La MMP sale de los streams de vatios de cada actividad (`computeMmp`,
 * `mmp.ts`). Una salida que solo existe en TrainingPeaks no trae streams, pero
 * puede traer su MMP ya calculada del fichero del reloj (`mmpTp`, por
 * `trainingpeaks_id`; ver `mmp-guardada.ts`): entra con ella. Si la salida
 * tiene streams de vatios (intervals.icu), mandan los streams y la
 * MMP de TrainingPeaks no se mira: la misma salida nunca cuenta dos veces.
 *
 * Puro. Lo llama `lib/carga/coach-queries.ts`.
 */
import type { Actividad } from "@/lib/actividades/fusion";
import { sportToDiscipline } from "./discipline";
import { computeMmp, STANDARD_WINDOWS_S, type MmpPoint, type MmpStreamInput } from "./mmp";
import { combinarMmp, type MmpDeActividad, type MmpGuardada } from "./mmp-guardada";

export interface CurvaDePotencia {
  puntos: MmpPoint[];
  /** Salidas de ciclismo del rango. */
  salidas: number;
  /** De ellas, las que traen potencia registrada (stream de vatios o la MMP de su fichero de TrainingPeaks). */
  conPotencia: number;
  /** Día (`AAAA-MM-DD`) de la primera salida con potencia del rango, o `null`. */
  primera: string | null;
}

/** El stream de vatios utilizable (con algún vatio) de una actividad, o `null`. */
function entradaDeStream(a: Actividad): MmpStreamInput | null {
  const s = a.detalle?.streams;
  if (!s || !Array.isArray(s.watts) || s.watts.length === 0) return null;
  if (!Number.isFinite(s.bucket_s) || s.bucket_s <= 0) return null;
  if (!s.watts.some((w) => Number.isFinite(w) && w > 0)) return null;
  return {
    activity_id: a.id,
    start_date_local: a.start_date_local,
    bucket_s: s.bucket_s,
    watts: s.watts,
    ...(Array.isArray(s.sampled_at_s) ? { sampled_at_s: s.sampled_at_s } : {}),
  };
}

/** Los streams de vatios utilizables (con algún vatio) de unas actividades. */
export function toMmpInputs(actividades: readonly Actividad[]): MmpStreamInput[] {
  return actividades.flatMap((a) => entradaDeStream(a) ?? []);
}

/**
 * La curva de las salidas de ciclismo cuyo día cae en `[desde, hasta]` (`desde`
 * null = sin límite). `mmpTp`: la MMP guardada de cada sesión de TrainingPeaks,
 * por su id (`tp-…`); sin ella (o vacía), la curva es la de los streams.
 * `ventanas`: las duraciones; por defecto las de siempre (5 s → 1 h, las que
 * lee el umbral por temporada y el modelo de potencia); la curva de picos pide
 * `VENTANAS_DE_PICOS_S` (5 s → 3 h, `mmp-guardada.ts`).
 */
export function curvaDelRango(
  actividades: readonly Actividad[],
  desde: string | null,
  hasta: string,
  mmpTp: ReadonlyMap<string, MmpGuardada> = new Map(),
  ventanas: readonly number[] = STANDARD_WINDOWS_S,
): CurvaDePotencia {
  const salidas = actividades.filter((a) => {
    if (sportToDiscipline(a.sport_type) !== "ciclismo") return false;
    const dia = a.start_date_local.slice(0, 10);
    return (desde == null || dia >= desde) && dia <= hasta;
  });

  const streams: MmpStreamInput[] = [];
  const guardadas: MmpDeActividad[] = [];
  let primera: string | null = null;
  for (const a of salidas) {
    const stream = entradaDeStream(a);
    const deTp = !stream && a.trainingpeaks_id ? mmpTp.get(a.trainingpeaks_id) : undefined;
    if (stream) streams.push(stream);
    else if (deTp) guardadas.push({ activity_id: a.id, start_date_local: a.start_date_local, mmp: deTp });
    else continue;
    const dia = a.start_date_local.slice(0, 10);
    if (primera == null || dia < primera) primera = dia;
  }

  return {
    puntos: combinarMmp(computeMmp(streams, [...ventanas]), guardadas),
    salidas: salidas.length,
    conPotencia: streams.length + guardadas.length,
    primera,
  };
}
