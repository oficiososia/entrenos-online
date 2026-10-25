/**
 * ZoneSplitBar — el REPARTO POR ZONA de un entreno, visible.
 *
 * POR QUÉ EXISTE. `lib/workouts/session-zone-split.ts` lleva desde su creación
 * repartiendo la dosis de una `WorkoutStructure` por zona (Z1..Z8), expandiendo
 * `repeat` y partiendo las rampas. Lo consumían el TID
 * (`lib/coaching/analysis-queries.ts`) y los tramos de asignación
 * (`lib/workouts/assignment-segments.ts`) — pero **ningún componente de UI**.
 * Resultado: un peldaño `2x20' Z4 + 6x15" Z7` se muestra con UNA sola
 * coordenada (la zona de su celda) y el entrenador nunca ve que dentro hay dos
 * zonas, ni cuál de las dos se lleva la dosis.
 *
 * Eso importa desde que la ZONA TITULAR pasa a decidirse por dosis ponderada
 * (decisión del entrenador, 2026-08-13): la coordenada de la celda es un
 * RESUMEN de este reparto, y un resumen que borra su propia fuente es
 * exactamente el patrón de "la consulta falló → no hay datos". La titular
 * nombra; esta barra enseña de qué.
 *
 * QUÉ PINTA. Una barra apilada (el ancho de cada tramo = su fracción de dosis)
 * más los códigos de las zonas de TRABAJO en orden de dosis descendente. El
 * detalle completo — dosis y % por zona — va en el `title`/`aria-label`, que es
 * donde cabe sin romper una tabla de 28px por fila.
 *
 * DECISIONES:
 * - **Z1 se pinta pero no se nombra.** Aparece como tramo de la barra (es dosis
 *   real que el atleta hace) pero no entra en la lista de códigos: por doctrina
 *   (`docs/metodologias/z1-base-clasificacion.md`) Z1 es sostén/recuperación, y
 *   meterlo en los códigos haría que CASI TODO peldaño se leyera "multi-zona",
 *   que es ruido, no señal.
 * - **`unknown` (pasos con dosis y sin zona) se pinta en gris.** No se descarta:
 *   es tiempo/metros que el atleta hace, y si un peldaño es mayoritariamente
 *   gris eso es información (el parser no lo entendió).
 * - **No mide nada nuevo.** Es presentación pura de `sessionZoneSplit`. La
 *   dureza (`lib/workouts/hardness.ts`) no interviene ni cambia.
 */

import * as React from "react";

import { ZONE_SOLID, isZoneCode, type ZoneCode } from "@/components/domain/zone-tokens";
import { sessionZoneSplit, type SessionZoneSplit } from "@/lib/workouts/session-zone-split";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Formato                                                                     */
/* -------------------------------------------------------------------------- */

/** `2400` → `40′`; `90` → `1′30″`; `45` → `45″`. */
function fmtSeconds(s: number): string {
  const total = Math.round(s);
  const min = Math.floor(total / 60);
  const sec = total % 60;
  if (min === 0) return `${sec}″`;
  if (sec === 0) return `${min}′`;
  return `${min}′${String(sec).padStart(2, "0")}″`;
}

/** `1200` → `1.200 m`. */
function fmtMeters(m: number): string {
  return `${Math.round(m).toLocaleString("es-ES")} m`;
}

function fmtDose(amount: number, unit: SessionZoneSplit["unit"]): string {
  return unit === "duration_s" ? fmtSeconds(amount) : fmtMeters(amount);
}

/* -------------------------------------------------------------------------- */
/* Modelo de presentación                                                      */
/* -------------------------------------------------------------------------- */

export interface ZoneSplitSlice {
  /** `null` = dosis con magnitud pero sin zona declarada. */
  zone: ZoneCode | null;
  amount: number;
  /** Fracción del total, 0-100. */
  pct: number;
}

export interface ZoneSplitSummary {
  slices: ZoneSplitSlice[];
  /**
   * Zonas de TRABAJO (Z1 fuera), de más a menos dosis **BRUTA** (sin ponderar
   * por zona). No es la «titular»: ésa sería la de dosis ponderada, que aún
   * no está cableada. Ver `describeZoneSplit`.
   */
  workZones: ZoneCode[];
  unit: SessionZoneSplit["unit"];
  total: number;
}

/**
 * Pasa de `SessionZoneSplit` (mapa crudo) a lo que la vista necesita: tramos
 * ordenados por zona ASC (para que la barra se lea siempre de suave a dura,
 * como una rampa) y la lista de zonas de trabajo ordenada por DOSIS DESC (para
 * que el primer código sea el que manda).
 */
export function summarizeZoneSplit(split: SessionZoneSplit): ZoneSplitSummary {
  const total = split.total;
  const entries: Array<{ zone: ZoneCode | null; amount: number }> = [];
  for (const [code, amount] of split.byZone) {
    if (amount <= 0) continue;
    entries.push({ zone: isZoneCode(code) ? code : null, amount });
  }
  if (split.unknown > 0) entries.push({ zone: null, amount: split.unknown });

  // Barra: por zona ascendente; lo desconocido, al final.
  const slices = entries
    .slice()
    .sort((a, b) => {
      if (a.zone === null) return 1;
      if (b.zone === null) return -1;
      return Number(a.zone.slice(1)) - Number(b.zone.slice(1));
    })
    .map((e) => ({ ...e, pct: total > 0 ? (100 * e.amount) / total : 0 }));

  const workZones = entries
    .filter((e): e is { zone: ZoneCode; amount: number } => e.zone !== null && e.zone !== "Z1")
    .sort((a, b) => b.amount - a.amount || Number(b.zone.slice(1)) - Number(a.zone.slice(1)))
    .map((e) => e.zone);

  return { slices, workZones, unit: split.unit, total };
}

/**
 * Texto completo del reparto — el que va al `title` y al `aria-label`.
 *
 * OJO CON LA PALABRA «DOMINANTE». Aquí NO se dice. Este componente ordena por
 * dosis **BRUTA** (minutos o metros tal cual). La «zona dominante» que decidiría
 * dónde se archiva el entreno es la de dosis **PONDERADA por zona**, y esa
 * regla no está cableada (los pesos ya son los publicados por Cejuela,
 * `ECO_ZONE_VALUE` en `lib/planning/zone-distribution.ts`, pero la titular
 * sigue siendo la zona más alta). Las dos cosas no coinciden siempre: en
 * `10x(1'Z6 + 40"Z7)` la dosis bruta dice Z6 (10′ contra 6′40″) y la ponderada
 * Z7 (10 × 9 = 90 contra 6,67 × 15 = 100). Llamar «dominante» a la bruta haría
 * creer que la decisión ya está tomada. Se dice lo que se mide: **más dosis,
 * sin ponderar**.
 */
export function describeZoneSplit(summary: ZoneSplitSummary): string {
  if (summary.total <= 0) return "Sin reparto por zonas";
  const partes = summary.slices.map(
    (s) =>
      `${s.zone ?? "sin zona"} ${fmtDose(s.amount, summary.unit)} (${s.pct.toFixed(0)}%)`,
  );
  const cabecera =
    summary.workZones.length >= 2
      ? `Multi-zona · más dosis: ${summary.workZones[0]}. `
      : "";
  return `${cabecera}Reparto: ${partes.join(" · ")}`;
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

interface ZoneSplitBarProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  /** `WorkoutStructure` cruda (se valida aquí) o un split ya calculado. */
  structure?: unknown;
  split?: SessionZoneSplit;
  /** Oculta los códigos de zona y deja solo la barra (para sitios muy estrechos). */
  barOnly?: boolean;
  /** Clases de la barra (ancho y alto): por defecto la de una celda de tabla, 40×10 px. */
  barClassName?: string;
}

export function ZoneSplitBar({
  structure,
  split: splitProp,
  barOnly = false,
  barClassName,
  className,
  ...props
}: ZoneSplitBarProps) {
  const split =
    splitProp ??
    (isValidStructure(structure) ? sessionZoneSplit(structure as WorkoutStructure) : null);

  if (!split || split.total <= 0) {
    return (
      <span className={cn("text-muted-foreground/40", className)} {...props}>
        —
      </span>
    );
  }

  const summary = summarizeZoneSplit(split);
  const detalle = describeZoneSplit(summary);
  const esMulti = summary.workZones.length >= 2;

  return (
    <span
      className={cn("inline-flex min-w-0 items-center gap-1.5", className)}
      title={detalle}
      {...props}
    >
      <span
        className={cn("flex h-2.5 w-10 shrink-0 overflow-hidden rounded-sm ring-1 ring-inset ring-border/60", barClassName)}
        role="img"
        aria-label={detalle}
      >
        {summary.slices.map((s, i) => (
          <span
            key={`${s.zone ?? "unknown"}-${i}`}
            className={cn(
              "h-full",
              s.zone ? ZONE_SOLID[s.zone] : "bg-muted-foreground/30",
            )}
            style={{ width: `${s.pct}%` }}
          />
        ))}
      </span>
      {barOnly ? null : (
        <span
          className={cn(
            "truncate font-mono text-xs leading-none",
            esMulti ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {summary.workZones.length > 0 ? summary.workZones.join("+") : "—"}
        </span>
      )}
    </span>
  );
}
