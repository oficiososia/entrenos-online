import * as React from "react";
import { CheckCircle2, AlertTriangle, XCircle, Activity } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { MicrocycleCompliance, ZoneCompliance, ZoneCode } from "@/lib/methodologies/compliance";

// ---------------------------------------------------------------------------
// Zone colour palette (Tailwind utility classes)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Friel 8-zone colour palette (progressive: green → yellow → orange → red → purple)
// Z1-Z2: zona_baja (aerobic)
// Z3-Z5: zona_media (tempo/threshold)
// Z6-Z8: zona_alta (VO2max/anaerobic/neuromuscular)
// ---------------------------------------------------------------------------

const ZONE_STYLES: Record<
  ZoneCode,
  { bar: string; label: string; bg: string }
> = {
  Z1: {
    bar: "bg-slate-400 dark:bg-slate-500",
    label: "text-slate-700 dark:text-slate-300",
    bg: "bg-slate-100 dark:bg-slate-800",
  },
  Z2: {
    bar: "bg-green-400 dark:bg-green-500",
    label: "text-green-700 dark:text-green-300",
    bg: "bg-green-50 dark:bg-green-900/30",
  },
  Z3: {
    bar: "bg-yellow-400 dark:bg-yellow-500",
    label: "text-yellow-700 dark:text-yellow-300",
    bg: "bg-yellow-50 dark:bg-yellow-900/30",
  },
  Z4: {
    bar: "bg-orange-400 dark:bg-orange-500",
    label: "text-orange-700 dark:text-orange-300",
    bg: "bg-orange-50 dark:bg-orange-900/30",
  },
  Z5: {
    bar: "bg-orange-600 dark:bg-orange-700",
    label: "text-orange-800 dark:text-orange-300",
    bg: "bg-orange-100 dark:bg-orange-900/40",
  },
  Z6: {
    bar: "bg-red-500 dark:bg-red-600",
    label: "text-red-700 dark:text-red-300",
    bg: "bg-red-50 dark:bg-red-900/30",
  },
  Z7: {
    bar: "bg-red-700 dark:bg-red-800",
    label: "text-red-900 dark:text-red-200",
    bg: "bg-red-100 dark:bg-red-950/50",
  },
  Z8: {
    bar: "bg-purple-600 dark:bg-purple-700",
    label: "text-purple-800 dark:text-purple-200",
    bg: "bg-purple-50 dark:bg-purple-900/30",
  },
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
    label: "Sin targets",
  },
} as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

function pctToWidth(pct: number): string {
  // Clamp to 0-100
  return `${Math.max(0, Math.min(100, pct))}%`;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ZoneRow({ zone }: { zone: ZoneCompliance }) {
  const style = ZONE_STYLES[zone.zone_code];
  const statusConfig = STATUS_CONFIG[zone.status];
  const StatusIcon = statusConfig.icon;

  const deltaStr =
    zone.delta > 0 ? `+${zone.delta}%` : zone.delta < 0 ? `${zone.delta}%` : "±0%";

  return (
    <div className="flex flex-col gap-1">
      {/* Label row */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "text-[11px] font-semibold uppercase tracking-wider",
            style.label,
          )}
        >
          {zone.zone_code}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {zone.target_pct}% obj / {zone.actual_pct}% real
          </span>
          <span
            className={cn(
              "font-mono text-[10px] tabular-nums",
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
        aria-valuenow={zone.actual_pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${zone.zone_code}: ${zone.actual_pct}% real, ${zone.target_pct}% objetivo`}
      >
        {/* Target ghost bar (lighter, behind) */}
        <div
          className="absolute inset-y-0 left-0 rounded-full opacity-30"
          style={{
            width: pctToWidth(zone.target_pct),
            backgroundColor: "currentColor",
          }}
        />
        {/* Actual bar (opaque, on top) */}
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full transition-[width]",
            style.bar,
          )}
          style={{ width: pctToWidth(zone.actual_pct) }}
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
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Cumplimiento metodológico — {microcycleLabel}
        </p>
        {compliance.overall !== "no_targets" ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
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
          Este microciclo no tiene targets de zona configurados.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {compliance.zones.map((z) => (
              <ZoneRow key={z.zone_code} zone={z} />
            ))}
          </div>

          {compliance.total_planned_seconds > 0 ? (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Total planificado:{" "}
              <span className="font-mono tabular-nums text-foreground">
                {formatDuration(compliance.total_planned_seconds)}
              </span>
            </p>
          ) : (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Sin entrenamientos planificados en este microciclo.
            </p>
          )}

          {/* Session type stats */}
          {sessionTypeCounts && sessionTypeCounts.length > 0 ? (
            <p className="mt-1.5 text-[11px] text-muted-foreground">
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
