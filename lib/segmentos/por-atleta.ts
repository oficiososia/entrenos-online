/**
 * LOS PASOS DE UN SEGMENTO, POR ATLETA — lo que la app del entrenador enseña
 * de un segmento suyo, que mide a TODOS sus atletas (paso 3 de
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md`, §9.8): la tabla «Tiempos» con una
 * fila por paso y el atleta que lo hizo, y el resumen de cada segmento en su
 * lista.
 *
 * Reglas (las mismas de `resumen.ts`, llevadas a varios atletas):
 *   · la diferencia de cada paso es contra el MEJOR DE ESE ATLETA, nunca
 *     contra el de otro: aquí no hay clasificación entre atletas;
 *   · el mejor de un atleta solo cuenta sus pasos `ok` (uno con el GPS dudoso
 *     o con una parada se enseña, marcado, y no es marca).
 *
 * LOS W/KG NO SE GUARDAN, SE DERIVAN AL LEER (`wKgDe`): potencia del paso
 * entre el peso que el atleta tenía EL DÍA de esa actividad
 * (`intervals_activities.datos->icu_weight`, el que intervals.icu pone en cada
 * actividad). `athletes.body_weight_kg` es un valor sin fecha y daría el peso
 * de hoy a un paso de hace meses. La columna `segmento_pasos.w_kg` se queda
 * vacía a propósito (ver §9.8).
 *
 * Lo usan la lectura (`del-entrenador-queries.ts`) y las pantallas de
 * `/athletes/segmentos` (`components/segmentos/`). PURO, con su test al lado.
 * Solo en la app del entrenador.
 */
import type { DeporteDeSegmento, PasoPorSegmento } from "./segmento";

/** Fuera de esto, el peso de una actividad no se cree (un 0, un dato en libras). Valor nuestro. */
export const PESO_CREIBLE = { minKg: 30, maxKg: 200 } as const;

/** W/kg de un paso con el peso de ese día; `null` sin potencia o sin un peso creíble. */
export function wKgDe(potenciaW: number | null, pesoKg: number | null | undefined): number | null {
  if (potenciaW == null || !(potenciaW > 0) || pesoKg == null || !Number.isFinite(pesoKg)) return null;
  if (pesoKg < PESO_CREIBLE.minKg || pesoKg > PESO_CREIBLE.maxKg) return null;
  return potenciaW / pesoKg;
}

/** Un paso con quién lo hizo y su sitio entre los de ese atleta. */
export interface FilaPorAtleta {
  paso: PasoPorSegmento;
  athleteId: string;
  /** El nombre del atleta. */
  atleta: string;
  /** Es el mejor tiempo de ESE atleta en el segmento (y es `ok`). */
  esSuMejor: boolean;
  /** Segundos sobre SU mejor (negativo si un paso que no es `ok` fue más rápido); `null` si no tiene mejor. */
  deltaS: number | null;
  wKg: number | null;
}

/**
 * Las filas de la tabla: cada paso con su atleta. `nombres` va por id de
 * atleta y `pesos` por id de actividad (kg ese día). Un paso sin atleta, o de
 * uno que no está en `nombres` (ya no es suyo), no sale.
 */
export function filasPorAtleta(
  pasos: readonly PasoPorSegmento[],
  nombres: ReadonlyMap<string, string>,
  pesos: ReadonlyMap<string, number> = new Map(),
): FilaPorAtleta[] {
  const mejor = new Map<string, number>();
  for (const p of pasos) {
    if (!p.athleteId || p.calidad !== "ok") continue;
    const m = mejor.get(p.athleteId);
    if (m == null || p.duracionS < m) mejor.set(p.athleteId, p.duracionS);
  }
  const filas: FilaPorAtleta[] = [];
  for (const paso of pasos) {
    const atleta = paso.athleteId ? nombres.get(paso.athleteId) : undefined;
    if (!paso.athleteId || atleta === undefined) continue;
    const suMejor = mejor.get(paso.athleteId) ?? null;
    filas.push({
      paso,
      athleteId: paso.athleteId,
      atleta,
      esSuMejor: paso.calidad === "ok" && suMejor != null && paso.duracionS <= suMejor,
      deltaS: suMejor == null ? null : Math.round(paso.duracionS) - Math.round(suMejor),
      wKg: wKgDe(paso.potenciaW, pesos.get(paso.actividadId)),
    });
  }
  return filas;
}

export type ColumnaPorAtleta = "atleta" | "fecha" | "tiempo" | "delta" | "ritmo" | "potencia" | "wkg" | "fc" | "vam";

/** Las columnas con dato en algún paso, en su orden. Carrera lleva ritmo; los vatios, los W/kg, el pulso y la VAM, solo si los hay. */
export function columnasPorAtleta(filas: readonly FilaPorAtleta[], deporte: DeporteDeSegmento): ColumnaPorAtleta[] {
  const columnas: ColumnaPorAtleta[] = ["atleta", "fecha", "tiempo", "delta"];
  if (deporte === "carrera") columnas.push("ritmo");
  if (filas.some((f) => f.paso.potenciaW != null)) columnas.push("potencia");
  if (filas.some((f) => f.wKg != null)) columnas.push("wkg");
  if (filas.some((f) => f.paso.fcMedia != null)) columnas.push("fc");
  if (filas.some((f) => f.paso.vamMh != null)) columnas.push("vam");
  return columnas;
}

export interface OrdenPorAtleta {
  por: ColumnaPorAtleta;
  ascendente: boolean;
}

/** Como llegan: el paso más reciente primero. */
export const ORDEN_INICIAL_POR_ATLETA: OrdenPorAtleta = { por: "fecha", ascendente: false };

const VALOR: Record<ColumnaPorAtleta, (f: FilaPorAtleta) => number | string | null> = {
  atleta: (f) => f.atleta,
  fecha: (f) => f.paso.inicioAt,
  tiempo: (f) => f.paso.duracionS,
  delta: (f) => f.deltaS,
  // El ritmo crece al revés que la velocidad: más lento, más segundos por km.
  ritmo: (f) => (f.paso.velocidadMs && f.paso.velocidadMs > 0 ? 1000 / f.paso.velocidadMs : null),
  potencia: (f) => f.paso.potenciaW,
  wkg: (f) => f.wKg,
  fc: (f) => f.paso.fcMedia,
  vam: (f) => f.paso.vamMh,
};

/** Tocar una cabecera: si ya manda, le da la vuelta; si no, empieza por lo que más se mira (nombre de la A a la Z, tiempo de menos a más, lo demás de más a menos). */
export function alTocarLaCabeceraPorAtleta(orden: OrdenPorAtleta, columna: ColumnaPorAtleta): OrdenPorAtleta {
  if (orden.por === columna) return { por: columna, ascendente: !orden.ascendente };
  return { por: columna, ascendente: columna === "atleta" || columna === "tiempo" || columna === "delta" || columna === "ritmo" };
}

/** Las filas en ese orden; las que no tienen el dato, al final; a igualdad, la más reciente primero. */
export function ordenarPorAtleta(filas: readonly FilaPorAtleta[], orden: OrdenPorAtleta): FilaPorAtleta[] {
  const valor = VALOR[orden.por];
  return [...filas].sort((a, b) => {
    const x = valor(a);
    const y = valor(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null) || b.paso.inicioAt.localeCompare(a.paso.inicioAt);
    const c = typeof x === "string" ? x.localeCompare(String(y), "es") : x - (y as number);
    return (orden.ascendente ? c : -c) || b.paso.inicioAt.localeCompare(a.paso.inicioAt);
  });
}

/** Un atleta con pasos en el segmento: para filtrar la tabla por él. */
export interface AtletaEnElSegmento {
  id: string;
  nombre: string;
  veces: number;
}

/** Los atletas que tienen algún paso, por nombre. */
export function atletasDelSegmento(filas: readonly FilaPorAtleta[]): AtletaEnElSegmento[] {
  const porId = new Map<string, AtletaEnElSegmento>();
  for (const f of filas) {
    const a = porId.get(f.athleteId);
    if (a) a.veces++;
    else porId.set(f.athleteId, { id: f.athleteId, nombre: f.atleta, veces: 1 });
  }
  return [...porId.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Lo que la lista del entrenador dice de cada segmento suyo. */
export interface ResumenDelEntrenador {
  /** Cuántos atletas distintos lo han recorrido. */
  atletas: number;
  veces: number;
  /** Cuándo fue el último paso (ISO); `null` sin pasos. */
  ultimoAt: string | null;
}

export function resumenDelEntrenador(pasos: ReadonlyArray<{ athleteId: string | null; inicioAt: string }>): ResumenDelEntrenador {
  const atletas = new Set<string>();
  let ultimoAt: string | null = null;
  for (const p of pasos) {
    if (p.athleteId) atletas.add(p.athleteId);
    if (!ultimoAt || p.inicioAt > ultimoAt) ultimoAt = p.inicioAt;
  }
  return { atletas: atletas.size, veces: pasos.length, ultimoAt };
}

/** Un orden para la lista: los que aún se miden antes que los archivados; dentro, el de paso más reciente primero y, sin pasos, por nombre. */
export function ordenarLosDelEntrenador<T extends { nombre: string; archivadoAt: string | null; resumen: ResumenDelEntrenador }>(segmentos: readonly T[]): T[] {
  return [...segmentos].sort(
    (a, b) =>
      Number(a.archivadoAt != null) - Number(b.archivadoAt != null) ||
      (b.resumen.ultimoAt ?? "").localeCompare(a.resumen.ultimoAt ?? "") ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
}

/** «3,42» W/kg, con dos decimales; sin dato, «—». */
export const wKgCorto = (v: number | null): string => (v == null ? "—" : v.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
