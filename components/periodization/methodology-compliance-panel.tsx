import * as React from "react";
import { CheckCircle2, AlertTriangle, XCircle, Activity } from "lucide-react";

import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MicrocycleCompliance, ZoneCompliance, ZoneCode } from "@/lib/methodologies/compliance";

// ---------------------------------------------------------------------------
// «PLAN», NUNCA «REAL» — y lo que queda fuera se dice
//
// Este panel etiquetaba «real» un número que sale de `workout_assignments`,
// o sea del PLAN, con CERO actividades sincronizadas en toda la base. Dos
// pestañas más allá, la Foto deja vacía la fila `ECO REAL` en las diez
// semanas: una superficie era honesta con que no hay nada medido y la otra
// se inventaba la palabra. «Real» queda reservado para lo que venga del reloj.
//
// Y el número tampoco era el plan entero: toda sesión sin
// `target_duration_seconds` se descartaba en silencio — el 40 % de lo
// planificado en la base, y no una muestra al azar (el 100 % del nado y el
// 100 % de la bici Z4/Z5 se prescriben en METROS). Por eso el panel decía
// «Z4 0 %» en una semana cuya propia cabecera anunciaba «1 Umbral». Ahora las
// no medibles se cuentan, se nombran por zona y se dicen debajo del reparto.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Colores de zona — token ÚNICO de dominio (`--zone-z*` de globals.css).
//
// Antes este panel REINVENTABA la paleta (Z4 en naranja, Z2 en verde…), así
// que un coach veía la MISMA Z4 en dos colores según la pantalla: esmeralda en
// la Foto/catálogo (token canónico) y naranja aquí. Ahora la barra usa el
// token de zona (`bg-zone-z4`), la superficie su versión translúcida y el label
// hereda `text-foreground` — exactamente como `ZoneBadge` / `ZONE_SESSION_TINT`.
// ---------------------------------------------------------------------------

const ZONE_STYLES: Record<
  ZoneCode,
  { bar: string; label: string; bg: string }
> = {
  Z1: { bar: "bg-zone-z1", label: "text-foreground", bg: "bg-zone-z1/15 dark:bg-zone-z1/20" },
  Z2: { bar: "bg-zone-z2", label: "text-foreground", bg: "bg-zone-z2/15 dark:bg-zone-z2/20" },
  Z3: { bar: "bg-zone-z3", label: "text-foreground", bg: "bg-zone-z3/15 dark:bg-zone-z3/20" },
  Z4: { bar: "bg-zone-z4", label: "text-foreground", bg: "bg-zone-z4/15 dark:bg-zone-z4/20" },
  Z5: { bar: "bg-zone-z5", label: "text-foreground", bg: "bg-zone-z5/15 dark:bg-zone-z5/20" },
  Z6: { bar: "bg-zone-z6", label: "text-foreground", bg: "bg-zone-z6/15 dark:bg-zone-z6/20" },
  Z7: { bar: "bg-zone-z7", label: "text-foreground", bg: "bg-zone-z7/15 dark:bg-zone-z7/20" },
  Z8: { bar: "bg-zone-z8", label: "text-foreground", bg: "bg-zone-z8/15 dark:bg-zone-z8/20" },
};

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const STATUS_CONFIG = {
  ok: {
    icon: CheckCircle2,
    className: "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-300",
    label: "dentro de rango",
  },
  warning: {
    icon: AlertTriangle,
    className: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
    label: "desviación leve",
  },
  error: {
    icon: XCircle,
    className: "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300",
    label: "desviación significativa",
  },
} as const;

const OVERALL_CONFIG = {
  meets: {
    icon: CheckCircle2,
    className: "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-300",
    label: "Cumple metodología",
  },
  minor_deviation: {
    icon: AlertTriangle,
    className: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
    label: "Desviación leve",
  },
  major_deviation: {
    icon: XCircle,
    className: "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300",
    label: "Desviación significativa",
  },
  no_targets: {
    icon: Activity,
    className: "border-border bg-muted/50 text-muted-foreground",
    label: "Sin objetivos",
  },
} as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * `45min` / `1h` / `1h 30min` — sólo este panel.
 *
 * Uno de los NUEVE «segundos → texto» del repo; el índice de los nueve, y
 * por qué NO se fusionan, está en `lib/format.ts`.
 */
function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

function pctToWidth(pct: number): string {
  // Clamp to 0-100. Esto es CSS, no prosa: aquí el punto decimal es el correcto
  // y `formatNumber` no pinta nada — `width: "18,8%"` no es una longitud válida.
  return `${Math.max(0, Math.min(100, pct))}%`;
}

/**
 * EL PORCENTAJE QUE LEE EL ENTRENADOR: `23.33` → `"23,33%"`, `18.8` → `"18,8%"`.
 *
 * Con `"auto"` porque en la MISMA fila conviven dos precisiones y ninguna fija
 * las cubre: `target_pct` sale de `microcycle_zone_targets` con dos decimales
 * (35 filas de 1.000 traen uno) y `plan_pct`/`delta` los redondea
 * `compliance.ts` a uno. El porqué entero está en `formatNumber`.
 *
 * La coma la pone `formatNumber`, que es la fuente ÚNICA del repo: este panel
 * NO se escribe su propio número. El `%` va pegado, como el resto de la app.
 */
function pct(value: number): string {
  return `${formatNumber(value, "auto")}%`;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ZoneRow({ zone }: { zone: ZoneCompliance }) {
  const style = ZONE_STYLES[zone.zone_code];
  const statusConfig = STATUS_CONFIG[zone.status];
  const StatusIcon = statusConfig.icon;

  const deltaStr =
    zone.delta > 0 ? `+${pct(zone.delta)}` : zone.delta < 0 ? pct(zone.delta) : "±0%";

  return (
    <div className="flex flex-col gap-1">
      {/* Label row */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "text-xs font-semibold uppercase tracking-wider",
            style.label,
          )}
        >
          {zone.zone_code}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {pct(zone.target_pct)} obj / {pct(zone.plan_pct)} plan
          </span>
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              zone.status === "ok"
                ? "text-green-600 dark:text-green-400"
                : zone.status === "warning"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-red-600 dark:text-red-400",
            )}
          >
            {deltaStr}
          </span>
          <StatusIcon
            className={cn(
              "size-3.5 shrink-0",
              zone.status === "ok"
                ? "text-green-500"
                : zone.status === "warning"
                  ? "text-amber-500"
                  : "text-red-500",
            )}
            aria-label={statusConfig.label}
          />
        </div>
      </div>

      {/* Progress bar */}
      <div
        className={cn("relative h-2.5 w-full overflow-hidden rounded-full", style.bg)}
        role="progressbar"
        aria-valuenow={zone.plan_pct}
        aria-valuemin={0}
        aria-valuemax={100}
        /* `aria-valuenow` es un NÚMERO por contrato ARIA, así que se queda
           crudo; sin `aria-valuetext` el lector lo cantaría tal cual y diría
           «dieciocho PUNTO ocho» en una pantalla en castellano. */
        aria-valuetext={pct(zone.plan_pct)}
        aria-label={`${zone.zone_code}: ${pct(zone.plan_pct)} del plan, ${pct(zone.target_pct)} objetivo`}
      >
        {/* Target ghost bar (misma zona, translúcida, detrás de la del plan) */}
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full opacity-30",
            style.bar,
          )}
          style={{ width: pctToWidth(zone.target_pct) }}
        />
        {/* Barra del PLAN (opaca, encima) */}
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full transition-[width]",
            style.bar,
          )}
          style={{ width: pctToWidth(zone.plan_pct) }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Session type stats (physiological tag counts per microcycle)
// ---------------------------------------------------------------------------

export interface SessionTypeCount {
  tagCode: string;
  tagLabel: string;
  count: number;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

interface MethodologyCompliancePanelProps {
  microcycleId: string;
  microcycleLabel: string;
  compliance: MicrocycleCompliance;
  /** Optional: physiological tag counts for this microcycle's sessions. */
  sessionTypeCounts?: SessionTypeCount[];
}

export function MethodologyCompliancePanel({
  microcycleLabel,
  compliance,
  sessionTypeCounts,
}: MethodologyCompliancePanelProps) {
  const overall = OVERALL_CONFIG[compliance.overall];
  const OverallIcon = overall.icon;

  return (
    <div className="rounded-md border border-border bg-card p-3">
      {/* Header */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Cumplimiento metodológico — {microcycleLabel}
        </p>
        {compliance.overall !== "no_targets" ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
              overall.className,
            )}
          >
            <OverallIcon className="size-3.5 shrink-0" aria-hidden="true" />
            {overall.label}
          </span>
        ) : null}
      </div>

      {compliance.overall === "no_targets" ? (
        <p className="text-xs text-muted-foreground">
          Esta semana no tiene objetivos de zona.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {compliance.zones.map((z) => (
              <ZoneRow key={z.zone_code} zone={z} />
            ))}
          </div>

          {compliance.total_planned_seconds > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Suman{" "}
              <span className="font-mono tabular-nums text-foreground">
                {formatDuration(compliance.total_planned_seconds)}
              </span>{" "}
              las{" "}
              <span className="font-mono tabular-nums text-foreground">
                {compliance.counted_sessions}
              </span>{" "}
              {compliance.counted_sessions === 1 ? "sesión" : "sesiones"} de
              esta semana que se miden en tiempo.
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              Sin entrenamientos planificados en este microciclo.
            </p>
          )}

          {/* LO QUE NO ENTRA EN LOS PORCENTAJES, dicho — no callado.
              Antes se descartaba en silencio toda sesión sin duración, que en
              la base es el 40 % de lo planificado y NO al azar: el nado entero
              y la bici de Z4/Z5 se prescriben en metros. De ahí salía la
              contradicción más cara del panel — «esta semana: 1 Umbral» junto
              a «Z4 0 %» en la misma tarjeta. */}
          {compliance.uncounted_sessions > 0 ? (
            <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
              Fuera de estos porcentajes:{" "}
              <span className="font-mono tabular-nums">
                {compliance.uncounted_sessions}
              </span>{" "}
              {compliance.uncounted_sessions === 1 ? "sesión" : "sesiones"}
              {compliance.uncounted_zones.length > 0
                ? ` (${compliance.uncounted_zones.join(" · ")})`
                : ""}{" "}
              que el catálogo prescribe en metros, no en tiempo. El reparto de
              arriba es solo el de las que sí duran.
            </p>
          ) : null}

          {/* Session type stats */}
          {sessionTypeCounts && sessionTypeCounts.length > 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Esta semana:</span>{" "}
              {sessionTypeCounts.map((tc, i) => (
                <React.Fragment key={tc.tagCode}>
                  {i > 0 ? <span className="mx-1 opacity-40">·</span> : null}
                  <span className="font-mono tabular-nums text-foreground">
                    {tc.count}
                  </span>{" "}
                  {tc.tagLabel}
                </React.Fragment>
              ))}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
