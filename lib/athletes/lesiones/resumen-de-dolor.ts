/**
 * resumen-de-dolor.ts — EL RESUMEN SEMANAL DEL DOLOR de una lesión, el mismo
 * para el atleta (su tarjeta «Tu lesión» en Nexo) y para el entrenador (el
 * banner de lesión de la ficha). Decisión del dueño del 12-nov-2026
 * (docs/specs/lesiones/REVISION.md §3.3).
 *
 * De los partes de UNA lesión (`injury_reports`): la semana lunes-domingo
 * CERRADA (la pasada; el domingo, la que acaba hoy) frente a la de antes —
 * partes, media y máximo del dolor de sesión, mañanas «no como siempre» y la
 * tendencia (`sube` / `baja` / `igual`, con `UMBRAL_DE_TENDENCIA` puntos de
 * media; a calibrar). Es un cálculo sobre lo que ya hay: no se guarda nada.
 *
 * PURO y SIN IMPORTS a propósito: la app del atleta tiene una copia idéntica
 * (`entrenos-atleta/lib/lesiones/resumen-de-dolor.ts`, vigilada por su
 * `npm run espejo:check`). Test colocado.
 */

/** Lo que se necesita de un parte (`injury_reports`). */
export interface ParteDeDolor {
  fecha: string;
  tipo: "sesion" | "manana_siguiente";
  dolor: number | null;
  como_siempre: boolean | null;
}

/** Puntos de media (0-10) a partir de los que la semana «sube» o «baja». A CALIBRAR. */
export const UMBRAL_DE_TENDENCIA = 1;

export type Tendencia = "sube" | "baja" | "igual";

export interface SemanaDeDolor {
  /** Lunes de la semana (ISO). */
  desde: string;
  /** Domingo de la semana (ISO). */
  hasta: string;
  /** Partes de dolor de sesión. */
  partes: number;
  /** Media del dolor de sesión, a una décima; `null` = sin partes. */
  media: number | null;
  maximo: number | null;
  /** Mañanas siguientes que NO fueron como siempre. */
  mananasMalas: number;
}

export interface ResumenDeDolor {
  semana: SemanaDeDolor;
  anterior: SemanaDeDolor;
  /** `null` = no hay con qué comparar (una de las dos sin partes). */
  tendencia: Tendencia | null;
}

function utc(iso: string): Date {
  return new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
}

function mas(iso: string, dias: number): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** El lunes de la semana de `iso`. PURA. */
export function lunesDe(iso: string): string {
  const dia = utc(iso).getUTCDay(); // 0 = domingo
  return mas(iso, dia === 0 ? -6 : 1 - dia);
}

/** La semana que se resume hoy: la que acaba hoy si es domingo; si no, la pasada. PURA. */
export function semanaQueSeResume(hoy: string): { desde: string; hasta: string } {
  const lunes = lunesDe(hoy);
  const domingo = mas(lunes, 6);
  if (domingo === hoy) return { desde: lunes, hasta: domingo };
  return { desde: mas(lunes, -7), hasta: mas(lunes, -1) };
}

/** Desde qué día hay que leer partes para poder resumir hoy (la semana de antes incluida). PURA. */
export function leerPartesDesde(hoy: string): string {
  return mas(semanaQueSeResume(hoy).desde, -7);
}

function semana(partes: readonly ParteDeDolor[], desde: string, hasta: string): SemanaDeDolor {
  const dentro = partes.filter((p) => p.fecha >= desde && p.fecha <= hasta);
  const dolores = dentro.filter((p) => p.tipo === "sesion" && p.dolor != null).map((p) => p.dolor!);
  const media = dolores.length > 0 ? Math.round((dolores.reduce((s, x) => s + x, 0) / dolores.length) * 10) / 10 : null;
  return {
    desde,
    hasta,
    partes: dolores.length,
    media,
    maximo: dolores.length > 0 ? Math.max(...dolores) : null,
    mananasMalas: dentro.filter((p) => p.tipo === "manana_siguiente" && p.como_siempre === false).length,
  };
}

/**
 * El resumen de la semana que toca (`semanaQueSeResume`) frente a la de antes.
 * `null` = no hay ningún parte en las dos: no hay nada que resumir. PURA.
 */
export function resumenDeDolor(partes: readonly ParteDeDolor[], hoy: string): ResumenDeDolor | null {
  const { desde, hasta } = semanaQueSeResume(hoy);
  const esta = semana(partes, desde, hasta);
  const antes = semana(partes, mas(desde, -7), mas(desde, -1));
  if (esta.partes === 0 && esta.mananasMalas === 0) return null;
  let tendencia: Tendencia | null = null;
  if (esta.media != null && antes.media != null) {
    const d = esta.media - antes.media;
    tendencia = d >= UMBRAL_DE_TENDENCIA ? "sube" : d <= -UMBRAL_DE_TENDENCIA ? "baja" : "igual";
  }
  return { semana: esta, anterior: antes, tendencia };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function dia(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1] ?? ""}`.trim();
}

function numero(x: number): string {
  return String(x).replace(".", ",");
}

/** «3-9 nov» / «27 oct-2 nov». PURA. */
export function rangoDeLaSemana(s: Pick<SemanaDeDolor, "desde" | "hasta">): string {
  return s.desde.slice(5, 7) === s.hasta.slice(5, 7) ? `${Number(s.desde.slice(8, 10))}-${dia(s.hasta)}` : `${dia(s.desde)}-${dia(s.hasta)}`;
}

export const TENDENCIA_EN_PALABRAS: Readonly<Record<Tendencia, string>> = { sube: "sube", baja: "baja", igual: "igual" };

/**
 * Las piezas de la línea, para pintarlas como datos (sin frases): «media 3»,
 * «máx 5», «4 partes», «2 mañanas peor», «baja (5)». PURA.
 */
export function datosDelResumen(r: ResumenDeDolor): string[] {
  const s = r.semana;
  const fuera: string[] = [];
  if (s.media != null) fuera.push(`media ${numero(s.media)}`);
  if (s.maximo != null) fuera.push(`máx ${s.maximo}`);
  fuera.push(`${s.partes} ${s.partes === 1 ? "parte" : "partes"}`);
  if (s.mananasMalas > 0) fuera.push(`${s.mananasMalas} ${s.mananasMalas === 1 ? "mañana peor" : "mañanas peor"}`);
  if (r.tendencia && r.anterior.media != null) fuera.push(`${TENDENCIA_EN_PALABRAS[r.tendencia]} (${numero(r.anterior.media)})`);
  return fuera;
}
