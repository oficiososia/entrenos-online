// ESPEJO de entrenos-atleta/lib/actividades/gemelas.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA MISMA SALIDA POR DOS CAMINOS (27-dic-2026): la que el atleta subió a mano
 * (.FIT, `source = 'NEXO_FIT'`) y la que intervals.icu trae después, o al
 * revés. Con la importación parada los atletas suben sus .FIT; cuando vuelva,
 * traerá de golpe los últimos 90 días y sin esto cada entreno saldría dos
 * veces y contaría dos veces en la carga. Puro: decide y funde, no escribe.
 *
 * LA REGLA (`parecido`). Son la misma salida si coinciden las tres cosas:
 *
 *   1. EL DEPORTE, por familia (nado, bici, a pie…: `familiaDeporte`). Un
 *      «Entreno» sin deporte vale con cualquiera.
 *   2. EL COMIENZO, a 5 minutos como mucho y nunca a más de la cuarta parte de
 *      lo que dura la más corta (dos series cortas seguidas no son la misma).
 *      Se compara el instante real (`start_date`) si las dos lo tienen; si no,
 *      la hora local.
 *   3. LA DURACIÓN, a 60 s o al 5 %, lo que dé más margen; en marcha contra en
 *      marcha o total contra total. Cada plataforma descuenta las pausas a su
 *      manera: basta con que cuadre una de las dos. Si la otra no dice cuánto
 *      dura, solo se da por la misma si empezó a menos de 2 minutos.
 *
 * El reparto es de una con una y de la pareja más próxima a la más lejana, así
 * que el resultado no depende del orden de lectura. Solo se casa una SUBIDA
 * con una IMPORTADA: dos importadas son siempre dos (su id es la sesión), y de
 * dos subidas se ocupa quien sube (`fit/subida.ts`), que no deja entrar la
 * segunda.
 *
 * QUÉ SE CONSERVA (`fundirSubida`): manda la importada, que es la que seguirá
 * actualizándose, y la subida rellena lo que le falte. La sesión del plan es
 * la que eligió el atleta a mano en cualquiera de las dos; si ninguna fue a
 * mano, la de la subida (es donde el atleta contó cómo le fue).
 */
import type { DetalleActividad, FilaIntervals } from "./fusion";

/** El valor de `intervals_activities.source` de lo subido a mano en Nexo. */
export const FUENTE_SUBIDA = "NEXO_FIT";

const MARGEN_COMIENZO_MS = 5 * 60_000;
const MARGEN_SIN_DURACION_MS = 2 * 60_000;
const MARGEN_DURACION_S = 60;
const MARGEN_DURACION = 0.05;

/** Lo que hace falta para reconocer una salida (columnas de `intervals_activities`). */
export type SalidaComparable = Pick<FilaIntervals, "start_date_local" | "start_date" | "type" | "moving_time_s" | "elapsed_time_s">;

/** Familia del deporte. Aquí vive la cuenta; `fusion.ts` la reexporta. */
export function familiaDeporte(type: string | null | undefined): string | null {
  if (!type) return null;
  const t = type.toLowerCase();
  if (t.includes("swim")) return "swim";
  if (t.includes("ride") || t.includes("bike") || t.includes("cycl")) return "ride";
  if (t.includes("run") || t.includes("walk") || t.includes("hike")) return "run";
  return t;
}

/** Un instante de la base o del fichero; sin zona escrita, como UTC (la hora local se guarda así). */
export function instante(v: string | null | undefined): number | null {
  if (!v) return null;
  const t = Date.parse(/(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(v) || v.length <= 10 ? v : `${v}Z`);
  return Number.isFinite(t) ? t : null;
}

const positivo = (v: number | null | undefined): number | null => (v != null && v > 0 ? v : null);

/** Lo que las separa (0 = idénticas), o `null` si no son la misma salida. */
export function parecido(a: SalidaComparable, b: SalidaComparable): number | null {
  const fa = familiaDeporte(a.type);
  const fb = familiaDeporte(b.type);
  if (fa && fb && fa !== fb && fa !== "workout" && fb !== "workout") return null;

  const conInstante = instante(a.start_date) != null && instante(b.start_date) != null;
  const ta = conInstante ? instante(a.start_date) : instante(a.start_date_local);
  const tb = conInstante ? instante(b.start_date) : instante(b.start_date_local);
  if (ta == null || tb == null) return null;
  const comienzo = Math.abs(ta - tb);

  const pares = [
    [positivo(a.moving_time_s), positivo(b.moving_time_s)],
    [positivo(a.elapsed_time_s), positivo(b.elapsed_time_s)],
  ].filter((p): p is [number, number] => p[0] != null && p[1] != null);
  if (pares.length === 0) return comienzo <= MARGEN_SIN_DURACION_MS ? 1 + comienzo / MARGEN_COMIENZO_MS : null;

  const masCorta = Math.min(...pares.map((p) => Math.min(...p)));
  if (comienzo > Math.min(MARGEN_COMIENZO_MS, masCorta * 250)) return null;
  const cuadran = pares.map(([x, y]) => Math.abs(x - y)).filter((d, i) => d <= Math.max(MARGEN_DURACION_S, MARGEN_DURACION * Math.max(...pares[i])));
  if (cuadran.length === 0) return null;
  return comienzo / MARGEN_COMIENZO_MS + Math.min(...cuadran) / masCorta;
}

/** La que más se parece a `salida` de una lista, o `null`. */
export function laMisma<T extends SalidaComparable>(salida: SalidaComparable, otras: readonly T[]): T | null {
  let mejor: { fila: T; d: number } | null = null;
  for (const fila of otras) {
    const d = parecido(salida, fila);
    if (d != null && (!mejor || d < mejor.d)) mejor = { fila, d };
  }
  return mejor?.fila ?? null;
}

type FilaConDueno = SalidaComparable & Pick<FilaIntervals, "id" | "athlete_id" | "source">;

/** De cada subida que ya está importada, el id de su importada (`subida → importada`). */
export function emparejarSubidas(filas: readonly FilaConDueno[]): Map<string, string> {
  const out = new Map<string, string>();
  const subidas = filas.filter((f) => f.source === FUENTE_SUBIDA);
  if (subidas.length === 0) return out;
  const importadas = filas.filter((f) => f.source !== FUENTE_SUBIDA);
  const parejas = subidas
    .flatMap((s) =>
      importadas.flatMap((i) => {
        if (i.athlete_id !== s.athlete_id) return [];
        const d = parecido(s, i);
        return d == null ? [] : [{ s: s.id, i: i.id, d }];
      }),
    )
    .sort((a, b) => a.d - b.d || a.s.localeCompare(b.s) || a.i.localeCompare(b.i));
  const usadas = new Set<string>();
  for (const p of parejas) {
    if (out.has(p.s) || usadas.has(p.i)) continue;
    out.set(p.s, p.i);
    usadas.add(p.i);
  }
  return out;
}

const vacio = (v: unknown): boolean => v == null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);

type Emparejado = Pick<FilaIntervals, "matched_assignment_id" | "manual_pair">;

/** La sesión del plan que se queda la importada al fundir las dos. */
export function sesionQueQueda(importada: Emparejado, subida: Emparejado): { matched_assignment_id: string | null; manual_pair: boolean } {
  const de = importada.manual_pair ? importada : subida.manual_pair || subida.matched_assignment_id ? subida : importada;
  return { matched_assignment_id: de.matched_assignment_id ?? null, manual_pair: de.manual_pair === true };
}

/**
 * El detalle fundido: lo de la importada, y lo que le falte, de la subida. La
 * serie va entera: si la importada no trae el recorrido y la subida sí, se
 * toma la de la subida (mezclar series de dos ficheros las desalinearía).
 */
export function fundirDetalle(
  importada: Partial<DetalleActividad> | null | undefined,
  subida: Partial<DetalleActividad> | null | undefined,
): Partial<DetalleActividad> | null {
  if (!subida) return importada ?? null;
  if (!importada) return subida;
  const out: Record<string, unknown> = { ...importada };
  for (const [k, v] of Object.entries(subida)) if (vacio(out[k]) && !vacio(v)) out[k] = v;
  if (!importada.streams?.lat && subida.streams?.lat) out.streams = subida.streams;
  return out as Partial<DetalleActividad>;
}

/** Los campos de la fila que no se rellenan: dicen de qué fila se trata, no de qué salida. */
const DE_LA_FILA = new Set(["id", "athlete_id", "source", "external_id", "matched_assignment_id", "manual_pair", "detalle", "subida_id"]);
/** La carga va en bloque: el TSS de una con la intensidad de la otra no cuadraría. */
const DE_LA_CARGA = new Set(["tss", "if_factor", "eco", "carga_base", "carga_motivo"]);

/** Los huecos de `importada` que `subida` sabe rellenar (solo las claves que cambian). */
export function huecosQueRellena(importada: Record<string, unknown>, subida: Record<string, unknown>): Record<string, unknown> {
  const sinCarga = vacio(importada.tss) && !vacio(subida.tss);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(subida)) {
    if (DE_LA_FILA.has(k) || vacio(v)) continue;
    if (DE_LA_CARGA.has(k) ? sinCarga : vacio(importada[k])) out[k] = v;
  }
  // Con la carga llega su motivo, también si es «ninguno».
  if (sinCarga && "carga_motivo" in subida && !vacio(importada.carga_motivo)) out.carga_motivo = subida.carga_motivo ?? null;
  // «Con pulso: no» no es un hueco, salvo que el pulso sí venga en la otra.
  if (importada.has_heartrate === false && subida.has_heartrate === true && vacio(importada.average_heartrate)) out.has_heartrate = true;
  return out;
}

/** Las dos filas → la de la importada, completa y con la sesión que queda. */
export function fundirSubida(importada: FilaIntervals, subida: FilaIntervals): FilaIntervals {
  const fila: FilaIntervals = {
    ...importada,
    ...(huecosQueRellena(importada as unknown as Record<string, unknown>, subida as unknown as Record<string, unknown>) as Partial<FilaIntervals>),
    ...sesionQueQueda(importada, subida),
    subida_id: subida.id,
  };
  if (importada.detalle !== undefined || subida.detalle !== undefined) fila.detalle = fundirDetalle(importada.detalle, subida.detalle);
  return fila;
}

/** Las filas de `intervals_activities` sin las subidas que ya están importadas, fundidas en la suya. */
export function sinSubidasRepetidas(filas: readonly FilaIntervals[]): readonly FilaIntervals[] {
  const pareja = emparejarSubidas(filas);
  if (pareja.size === 0) return filas;
  const porId = new Map(filas.map((f) => [f.id, f]));
  const subidaDe = new Map([...pareja].map(([s, i]) => [i, porId.get(s)!]));
  return filas.flatMap((f) => {
    if (pareja.has(f.id)) return [];
    const suya = subidaDe.get(f.id);
    return suya ? [fundirSubida(f, suya)] : [f];
  });
}
