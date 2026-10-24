/**
 * LO IMPORTADO Y LO QUE FALTA — por atleta, hasta dónde llega lo que entró de
 * TrainingPeaks, qué semanas tienen plan y nada hecho, y el rango EXACTO que el
 * entrenador tiene que pedir en TP («Export Data») para completarlo.
 *
 * Es la lectura periódica de lo hecho mientras no hay Garmin directo ni
 * intervals.icu: cada cierto tiempo el entrenador exporta de TP y lo sube. Esta
 * tabla le dice, atleta a atleta, desde qué día.
 *
 * ## El rango que se pide
 *
 *   · **Desde** = el día de la última sesión importada de TP (ese día incluido:
 *     pudo quedar a medias, y repetirlo no duplica nada —cada fila lleva su
 *     huella, `huella.ts`—). Si hay semanas con hueco ANTES de ese día dentro
 *     de lo que se mira, desde el lunes de la primera: el atleta pudo
 *     sincronizar tarde, y volver a pedirlas es gratis por la misma huella.
 *   · Sin nada importado de TP: el lunes de la primera semana con hueco; y si
 *     tampoco hay huecos, el primer día de la temporada en curso
 *     (`temporada.ts`, hoy el 1-nov).
 *   · **Hasta** = hoy.
 *   · TP no da más de 12 meses por descarga (`docs/importar-trainingpeaks.md`):
 *     un rango más largo sale partido en trozos de 12 meses como mucho
 *     (`MAX_DIAS_POR_DESCARGA`), contiguos y sin solape.
 *
 * ## Una semana con hueco
 *
 * Una semana (lunes a domingo) de las últimas `SEMANAS_MIRADAS` con algún
 * entreno planificado en un día YA PASADO (hoy no cuenta: aún puede hacerlo) y
 * NINGÚN día hecho en toda la semana: ni una actividad de ninguna fuente ni un
 * entreno marcado como hecho. Una semana a medias (hizo 3 de 5) no es hueco:
 * saltarse sesiones es normal; una semana entera en blanco con plan es la señal
 * de que falta importar.
 *
 * Lo lee `cobertura-queries.ts` y lo pinta `components/athletes/importar-tp/al-dia.tsx`.
 * Puro.
 */

import { temporadaDe } from "./temporada";

/** Cuántas semanas hacia atrás se miran los huecos (la actual incluida). Parámetro: cambiarlo aquí. */
export const SEMANAS_MIRADAS = 12;

/**
 * Lo más largo que TP da en una descarga: 365 días contando los dos extremos
 * (una temporada de 1-nov a 31-oct, que TP aceptó el 20-oct-2026).
 */
export const MAX_DIAS_POR_DESCARGA = 365;

export interface DatosDeCobertura {
  /** Último día (`AAAA-MM-DD`) con una sesión importada de TP; null si nunca se importó. */
  ultimaDeTp: string | null;
  /** Días con algún entreno planificado (puede repetir días). */
  planificados: readonly string[];
  /** Días con algo hecho: actividades de cualquier fuente o entrenos marcados como hechos. */
  hechos: readonly string[];
}

export interface Descarga {
  desde: string;
  hasta: string;
}

export interface CoberturaDeAtleta {
  ultimaDeTp: string | null;
  /** Los lunes de las semanas con hueco, de la más antigua a la más reciente. */
  semanasConHueco: string[];
  /** Lo que hay que pedir en TP, en trozos de 12 meses como mucho (siempre al menos uno: hasta hoy). */
  descargas: Descarga[];
}

const DIA_MS = 86_400_000;

function aFecha(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function aIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** `iso` + `n` días. */
export function sumarDias(iso: string, n: number): string {
  return aIso(new Date(aFecha(iso).getTime() + n * DIA_MS));
}

/** El lunes de la semana de `iso`. */
export function lunesDe(iso: string): string {
  const dow = aFecha(iso).getUTCDay(); // 0 = domingo
  return sumarDias(iso, -((dow + 6) % 7));
}

/** Las semanas con hueco (ver la cabecera), mirando `semanas` hacia atrás desde la de `hoy`. */
export function semanasConHueco(
  planificados: readonly string[],
  hechos: readonly string[],
  hoy: string,
  semanas: number = SEMANAS_MIRADAS,
): string[] {
  const primerLunes = sumarDias(lunesDe(hoy), -7 * (semanas - 1));
  const conPlan = new Set<string>();
  for (const d of planificados) if (d >= primerLunes && d < hoy) conPlan.add(lunesDe(d));
  const conHecho = new Set<string>();
  for (const d of hechos) if (d >= primerLunes && d <= hoy) conHecho.add(lunesDe(d));
  return [...conPlan].filter((l) => !conHecho.has(l)).sort();
}

/** Parte `desde → hasta` en trozos de `MAX_DIAS_POR_DESCARGA` días como mucho, contiguos. */
export function partirEnDescargas(desde: string, hasta: string, maxDias: number = MAX_DIAS_POR_DESCARGA): Descarga[] {
  if (desde > hasta) return [];
  const trozos: Descarga[] = [];
  let inicio = desde;
  while (inicio <= hasta) {
    const fin = sumarDias(inicio, maxDias - 1);
    trozos.push({ desde: inicio, hasta: fin < hasta ? fin : hasta });
    inicio = sumarDias(fin, 1);
  }
  return trozos;
}

/** El rango a pedir (ver la cabecera). */
export function rangoAExportar(ultimaDeTp: string | null, huecos: readonly string[], hoy: string): Descarga[] {
  const candidatos = [ultimaDeTp, huecos[0] ?? null].filter((d): d is string => d !== null);
  const desde = candidatos.length > 0 ? candidatos.sort()[0] : temporadaDe(hoy).inicio;
  return partirEnDescargas(desde > hoy ? hoy : desde, hoy);
}

export function coberturaDeAtleta(d: DatosDeCobertura, hoy: string, semanas: number = SEMANAS_MIRADAS): CoberturaDeAtleta {
  const huecos = semanasConHueco(d.planificados, d.hechos, hoy, semanas);
  return { ultimaDeTp: d.ultimaDeTp, semanasConHueco: huecos, descargas: rangoAExportar(d.ultimaDeTp, huecos, hoy) };
}
