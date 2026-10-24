/**
 * LOS UMBRALES DEL TSS CON FECHA — lo puro, del lado del entrenador.
 *
 * El historial vive en la base (`athlete_physiology_history`, migración
 * 20261016150000): cada cambio de `athlete_physiology` deja su foto solo, y el
 * TSS de cada actividad usa la de su día (`getUmbralesPorFecha`,
 * `lib/actividades/metrics-sql.ts`). Aquí, lo que la ficha necesita encima de eso:
 *
 *   · «vigente desde»: validar la fecha que elige el entrenador
 *     (`comprobarVigenteDesde`, nunca futura) y saber si hay que moverla a un
 *     día pasado (`hayQueFechar`); el día de hoy del navegador (`diaLocal`);
 *   · descartar la propuesta del atleta: desde cuándo vale el número que se
 *     va (`inicioDelValorQueSeVa`), para corregirlo también hacia atrás;
 *   · la línea «3:40 hasta 12 oct» de cada fila (`textosDeCambiosPrevios`).
 *
 * Lo llaman las actions de umbrales (`app/(app)/athletes/actions.ts`), el
 * guardado de la FC (`guardar-fc-core.ts`), `umbrales-con-fecha-core.ts`, la
 * ficha (`app/(app)/athletes/[id]/page.tsx`) y sus componentes.
 */
import type { PhysiologyThresholds } from "@/lib/actividades/metrics";
import type { FotoDeUmbrales } from "@/lib/actividades/metrics-sql";
import { formatNumber, formatPaceValue } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";

/** Las cinco columnas de `athlete_physiology` que tienen foto. */
export type ColumnaDelTss =
  | "ftp_watts"
  | "threshold_pace_s_per_km"
  | "css_swim_s_per_100m"
  | "threshold_hr"
  | "max_hr";

/** Columna de la base → campo de `PhysiologyThresholds` (el de las fotos). */
export const CAMPO_DE_COLUMNA: Readonly<Record<ColumnaDelTss, keyof PhysiologyThresholds>> = {
  ftp_watts: "ftpWatts",
  threshold_pace_s_per_km: "thresholdPaceSPerKm",
  css_swim_s_per_100m: "cssSwimSPer100m",
  threshold_hr: "thresholdHr",
  max_hr: "maxHr",
};

export function esColumnaDelTss(k: string): k is ColumnaDelTss {
  return Object.prototype.hasOwnProperty.call(CAMPO_DE_COLUMNA, k);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** El día de hoy EN EL NAVEGADOR (hora local), `YYYY-MM-DD`. */
export function diaLocal(ahora: Date = new Date()): string {
  return `${ahora.getFullYear()}-${pad(ahora.getMonth() + 1)}-${pad(ahora.getDate())}`;
}

/** El día de hoy en UTC (el de la base y el del servidor), `YYYY-MM-DD`. */
export function hoyUtc(ahora: Date = new Date()): string {
  return ahora.toISOString().slice(0, 10);
}

function sumarDias(dia: string, dias: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

function esDiaReal(dia: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
  const [y, m, d] = dia.split("-").map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/**
 * ¿Vale la fecha «vigente desde»? `null` si vale (o no viene: es hoy), o el
 * error en palabras del entrenador. Se admite un día por delante de `hoy`
 * (UTC): entre la medianoche local y la de UTC, el «hoy» del navegador ya es
 * mañana para el servidor.
 */
export function comprobarVigenteDesde(
  desde: string | null | undefined,
  hoy: string,
): string | null {
  if (desde == null || desde === "") return null;
  if (!esDiaReal(desde)) return "La fecha de «desde» no es válida.";
  if (desde > sumarDias(hoy, 1)) return "La fecha de «desde» no puede ser futura.";
  return null;
}

/** ¿Hay que mover la foto de hoy a un día pasado? */
export function hayQueFechar(desde: string | null | undefined, hoy: string): desde is string {
  return desde != null && desde !== "" && desde < hoy;
}

/** El aviso cuando el valor se guardó pero no se pudo fechar en `desde`. */
export function mensajeSinFechar(que: string, desde: string): string {
  return `${que} se guardó, pero vale desde hoy: no se ha podido fechar el ${formatShortDate(desde)}. Guarda otra vez para reintentarlo.`;
}

/**
 * Desde qué día lleva el historial el valor `valor` en `campo` sin
 * interrupción hasta la última foto (`null` si la última no lo lleva). Al
 * DESCARTAR la propuesta del atleta, su número se corrige en todo ese tramo:
 * descartarlo y seguir midiendo con él la carga pasada no sería descartar.
 */
export function inicioDelValorQueSeVa(
  fotos: readonly FotoDeUmbrales[],
  campo: keyof PhysiologyThresholds,
  valor: number | null,
): string | null {
  if (fotos.length === 0 || valor == null) return null;
  let inicio: string | null = null;
  for (let i = fotos.length - 1; i >= 0; i--) {
    if (fotos[i][campo] !== valor) break;
    inicio = fotos[i].validFrom;
  }
  return inicio;
}

/** El valor que había antes del último cambio de `campo`, y su último día. */
export function cambioPrevio(
  fotos: readonly FotoDeUmbrales[],
  campo: keyof PhysiologyThresholds,
): { valor: number; hasta: string } | null {
  for (let i = fotos.length - 1; i >= 1; i--) {
    const antes = fotos[i - 1][campo];
    if (fotos[i][campo] === antes) continue;
    return antes == null ? null : { valor: antes, hasta: sumarDias(fotos[i].validFrom, -1) };
  }
  return null;
}

export type FilaDeUmbral = "natacion" | "ciclismo" | "carrera" | "fc";

/**
 * La línea mínima de cada fila de la tarjeta: el valor anterior y hasta
 * cuándo valió («3:40 hasta 12 oct», «250 W hasta 12 oct»). Solo las filas
 * que han cambiado alguna vez; en la FC, la umbral (la que entra en el TSS) y,
 * si esa no cambió, la máxima.
 */
export function textosDeCambiosPrevios(
  fotos: readonly FotoDeUmbrales[],
): Partial<Record<FilaDeUmbral, string>> {
  const out: Partial<Record<FilaDeUmbral, string>> = {};
  const hasta = (dia: string) => `hasta ${formatShortDate(dia)}`;

  const css = cambioPrevio(fotos, "cssSwimSPer100m");
  if (css) out.natacion = `${formatPaceValue(css.valor)} ${hasta(css.hasta)}`;
  const ritmo = cambioPrevio(fotos, "thresholdPaceSPerKm");
  if (ritmo) out.carrera = `${formatPaceValue(ritmo.valor)} ${hasta(ritmo.hasta)}`;
  const ftp = cambioPrevio(fotos, "ftpWatts");
  if (ftp) out.ciclismo = `${formatNumber(ftp.valor)} W ${hasta(ftp.hasta)}`;
  const umbral = cambioPrevio(fotos, "thresholdHr");
  const max = cambioPrevio(fotos, "maxHr");
  if (umbral) out.fc = `${umbral.valor} ${hasta(umbral.hasta)}`;
  else if (max) out.fc = `máx ${max.valor} ${hasta(max.hasta)}`;
  return out;
}
