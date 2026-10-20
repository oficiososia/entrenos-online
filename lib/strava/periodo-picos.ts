/**
 * LOS PERIODOS DE LAS CURVAS DE PICOS — qué días miran la curva de potencia
 * de bici y la de ritmo de carrera de la pestaña «Carga», y con qué se
 * comparan. Por defecto, el MEJOR HISTÓRICO (todo lo que tiene el atleta, de
 * todas las fuentes) y SIN comparar: lo pidió el entrenador el 20-oct («hay
 * que poner el histórico, mejor histórico, y luego si ya comparamos o no es
 * otra cosa»). Comparar es una opción aparte: se elige el segundo periodo.
 *
 * No sigue al periodo de la pestaña (`periodo-curva.ts`, el de la tabla de
 * volúmenes y las zonas): un pico es «lo mejor que ha hecho», y su referencia
 * es el histórico. Los rangos fijos salen de `rangoDelPreset` (la misma cuenta
 * de 30 d, 90 d, 6 m, 1 año y temporadas); «año en curso» es del 1 de enero a
 * hoy.
 *
 * Vive en la URL (`?picos=…&picosvs=…`), así el enlace se comparte y se pinta
 * en el servidor. Puro. Lo llaman la página de análisis y
 * `components/strava/selector-periodo-picos.tsx`.
 */
import { rangoDelPreset, textoDelRango } from "./periodo-curva";

export const PRESETS_PICOS = ["todo", "ano", "1a", "6m", "90d", "30d", "temporada", "temporada-anterior"] as const;
export type PresetPicos = (typeof PRESETS_PICOS)[number];

export const PARAMS_PICOS = { principal: "picos", comparado: "picosvs" } as const;

/** Un periodo de picos: sus días (`desde: null` = sin límite) y su nombre. */
export interface RangoDePicos {
  preset: PresetPicos;
  desde: string | null;
  hasta: string;
}

export interface PeriodosDePicos {
  principal: RangoDePicos;
  /** `null` = sin comparar (por defecto). */
  comparado: RangoDePicos | null;
}

type ParametrosUrl = Record<string, string | string[] | undefined>;

const primero = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const esPreset = (v: string | undefined): v is PresetPicos => v != null && (PRESETS_PICOS as readonly string[]).includes(v);

/** Los días de un preset, vistos desde `hoy`. */
export function rangoDePicos(preset: PresetPicos, hoy: string): RangoDePicos {
  if (preset === "ano") return { preset, desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy };
  return { preset, ...rangoDelPreset(preset, hoy) };
}

/** Los dos periodos de la URL. Lo que no se entienda: histórico y sin comparar. */
export function leerPeriodosDePicos(sp: ParametrosUrl, hoy: string): PeriodosDePicos {
  const p = primero(sp[PARAMS_PICOS.principal]);
  const c = primero(sp[PARAMS_PICOS.comparado]);
  const principal = rangoDePicos(esPreset(p) ? p : "todo", hoy);
  const comparado = esPreset(c) && c !== principal.preset ? rangoDePicos(c, hoy) : null;
  return { principal, comparado };
}

/** El primer día que hay que leer para cubrir los rangos dados (`null` = sin límite). */
export function primerDiaDe(rangos: ReadonlyArray<{ desde: string | null } | null>): string | null {
  let out: string | undefined;
  for (const r of rangos) {
    if (!r) continue;
    if (r.desde == null) return null;
    if (out == null || r.desde < out) out = r.desde;
  }
  return out ?? null;
}

/**
 * El enlace a unos periodos, CONSERVANDO el resto de la URL (el periodo de la
 * pestaña, la agrupación de volúmenes): cambiar los picos no cambia lo demás.
 * Sin `comparado`, el parámetro se quita.
 */
export function hrefDePicos(base: string, sp: ParametrosUrl, principal: PresetPicos, comparado: PresetPicos | null): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (k === PARAMS_PICOS.principal || k === PARAMS_PICOS.comparado) continue;
    const x = primero(v);
    if (x != null) q.set(k, x);
  }
  q.set(PARAMS_PICOS.principal, principal);
  if (comparado && comparado !== principal) q.set(PARAMS_PICOS.comparado, comparado);
  return `${base}?${q.toString()}`;
}

/** ¿Viene la URL con los periodos de picos? (La página abre entonces «Carga».) */
export function urlPideLosPicos(sp: ParametrosUrl): boolean {
  return primero(sp[PARAMS_PICOS.principal]) != null || primero(sp[PARAMS_PICOS.comparado]) != null;
}

/** El nombre corto del botón y el de la leyenda. */
export const NOMBRE_DE_PICOS: Readonly<Record<PresetPicos, { corto: string; largo: string }>> = {
  todo: { corto: "Histórico", largo: "Mejor histórico" },
  ano: { corto: "Año", largo: "Año en curso" },
  "1a": { corto: "12 m", largo: "Últimos 12 meses" },
  "6m": { corto: "6 m", largo: "Últimos 6 meses" },
  "90d": { corto: "90 d", largo: "Últimos 90 días" },
  "30d": { corto: "30 d", largo: "Últimos 30 días" },
  temporada: { corto: "Temp.", largo: "Temporada actual" },
  "temporada-anterior": { corto: "Temp. ant.", largo: "Temporada anterior" },
};

/**
 * La leyenda de un periodo con sus fechas reales: «Mejor histórico · 1 nov
 * 2024 – 20 oct 2026». En el histórico empieza en la primera sesión con dato
 * (`primera`); sin ninguna, solo el nombre.
 */
export function leyendaDePicos(r: RangoDePicos, primera: string | null): string {
  const desde = r.desde ?? primera;
  const nombre = NOMBRE_DE_PICOS[r.preset].largo;
  return desde && desde <= r.hasta ? `${nombre} · ${textoDelRango({ desde, hasta: r.hasta })}` : nombre;
}
