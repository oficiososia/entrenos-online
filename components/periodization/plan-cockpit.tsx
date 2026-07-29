import * as React from "react";

import { cn } from "@/lib/utils";
import { phaseBorderFromHex } from "@/components/domain/zone-tokens";
import {
  BLOCK_MODE_LABELS,
  type BlockMode,
} from "@/lib/periodization/block-modes";
import { formatShortDate } from "@/lib/periodization/utils";
import type {
  CockpitWeekRef,
  HoursKpi,
  PlanCockpit,
} from "@/lib/periodization/plan-cockpit";

/**
 * plan-cockpit.tsx — cabina de mando de la pestaña "Resumen".
 *
 * Sustituye a los cuatro KPIs de vanidad (semana N/M, días restantes,
 * % completado, fase actual): ninguno movía una decisión. Estos cinco sí —
 * horas de esta semana contra su objetivo, si la carga sube o baja, cuánto
 * queda para el evento, qué hay pendiente de validar y cuántos avisos tiene el
 * motor abiertos— y debajo la franja de mesociclos, que es el mapa del plan.
 *
 * Server Component: no hay estado ni interacción salvo el ancla a los avisos
 * (`#plan-avisos`, un hash puro que NO dispara navegación RSC — esta pantalla
 * ya arrastra historial de statement_timeout y no puede permitirse refetches
 * gratuitos por hacer click en una cifra).
 *
 * Todos los números los computa `lib/periodization/plan-cockpit.ts` (puro y
 * testeado); aquí sólo se pintan.
 */

/* -------------------------------------------------------------------------- */
/* Tile                                                                       */
/* -------------------------------------------------------------------------- */

type Tone = "neutral" | "ok" | "warn";

const TONE_CLS: Record<Tone, string> = {
  neutral: "text-foreground",
  ok: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
};

interface KpiTileProps {
  label: string;
  value: string;
  /** Segunda línea: la referencia contra la que se lee la cifra. */
  hint?: string | null;
  tone?: Tone;
  /** Cifra secundaria a la derecha del valor (Δ%, objetivo…). */
  delta?: { text: string; tone: Tone } | null;
  /** Ancla interna (#id). Sin navegación RSC. */
  href?: string;
}

function KpiTile({ label, value, hint, tone = "neutral", delta, href }: KpiTileProps) {
  const body = (
    <>
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className={cn("font-mono text-xl leading-none tabular-nums", TONE_CLS[tone])}>
          {value}
        </span>
        {delta ? (
          <span
            className={cn(
              "font-mono text-xs leading-none tabular-nums",
              TONE_CLS[delta.tone],
            )}
          >
            {delta.text}
          </span>
        ) : null}
      </span>
      <span className="truncate text-[11px] leading-tight text-muted-foreground">
        {hint ?? " "}
      </span>
    </>
  );

  const cls =
    "flex flex-col gap-1 rounded-md border border-border bg-card px-2.5 py-2";

  if (href) {
    return (
      <a href={href} className={cn(cls, "transition-colors hover:border-foreground/30")}>
        {body}
      </a>
    );
  }
  return <div className={cls}>{body}</div>;
}

/* -------------------------------------------------------------------------- */
/* Formateo                                                                   */
/* -------------------------------------------------------------------------- */

/** Segundos → "12,5 h" (una décima, es el idioma del coach para el volumen). */
function formatHours(seconds: number): string {
  const hours = seconds / 3600;
  return `${hours.toLocaleString("es-ES", { maximumFractionDigits: 1 })} h`;
}

function formatSignedPct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`;
}

function hoursTone(status: HoursKpi["status"]): Tone {
  if (status === "ok") return "ok";
  if (status === "off") return "warn";
  return "neutral";
}

/** El Δ de carga NO es bueno ni malo por sí mismo (una descarga baja a
 *  propósito): sólo se tiñe de ámbar el salto grande hacia arriba, que es el
 *  que puede pasarse de rampa. Todo lo demás, neutro. */
function loadDeltaTone(deltaPct: number): Tone {
  return deltaPct > 15 ? "warn" : "neutral";
}

const WEEK_KIND_HINT: Record<CockpitWeekRef["kind"], string> = {
  current: "Semana en curso",
  next: "Aún sin empezar",
  last: "Plan terminado",
};

/* -------------------------------------------------------------------------- */
/* Franja de mesociclos                                                       */
/* -------------------------------------------------------------------------- */

export interface CockpitMesocycle {
  id: string;
  start_date: string;
  end_date: string;
  coach_block_mode: string | null;
  phase: { name: string; color_hex: string };
  weeks: number;
}

function MesocycleStrip({
  mesocycles,
  currentMesocycleId,
}: {
  mesocycles: readonly CockpitMesocycle[];
  currentMesocycleId: string | null;
}) {
  if (mesocycles.length === 0) return null;
  return (
    <div
      aria-label="Bloques del plan"
      className="flex gap-1.5 overflow-x-auto pb-0.5"
    >
      {mesocycles.map((m) => {
        const isCurrent = m.id === currentMesocycleId;
        const mode =
          m.coach_block_mode && m.coach_block_mode in BLOCK_MODE_LABELS
            ? BLOCK_MODE_LABELS[m.coach_block_mode as BlockMode]
            : null;
        return (
          <div
            key={m.id}
            className={cn(
              "flex min-w-[8.5rem] flex-1 flex-col gap-0.5 rounded-md border bg-card px-2 py-1.5",
              isCurrent && "ring-1 ring-foreground/25",
            )}
            style={{ borderColor: phaseBorderFromHex(m.phase.color_hex) }}
          >
            <span className="flex items-center gap-1.5">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: m.phase.color_hex }}
                aria-hidden="true"
              />
              <span className="truncate text-xs font-medium text-foreground">
                {m.phase.name}
              </span>
              {mode ? (
                <span className="shrink-0 rounded-sm bg-muted px-1 text-[10px] font-medium leading-4 text-muted-foreground">
                  {mode}
                </span>
              ) : null}
            </span>
            <span className="font-mono text-[11px] leading-tight tabular-nums text-muted-foreground">
              {formatShortDate(m.start_date)} – {formatShortDate(m.end_date)} ·{" "}
              {m.weeks} sem
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Cabina                                                                     */
/* -------------------------------------------------------------------------- */

interface PlanCockpitPanelProps {
  cockpit: PlanCockpit;
  /** Entrenos GENERADOS pendientes de validar (mismo conteo que el badge). */
  pendingValidationCount: number;
  /** Avisos activos del motor (`plan_warnings` + los derivados al leer). */
  warningsCount: number;
  mesocycles: readonly CockpitMesocycle[];
  currentMesocycleId: string | null;
}

export function PlanCockpitPanel({
  cockpit,
  pendingValidationCount,
  warningsCount,
  mesocycles,
  currentMesocycleId,
}: PlanCockpitPanelProps) {
  const { week, hours, load, event } = cockpit;

  /* --- 1. Horas de la semana vs objetivo --------------------------------- */
  const hoursValue = hours.seconds != null ? formatHours(hours.seconds) : "—";
  const hoursHint =
    hours.targetHours != null
      ? `Objetivo ${hours.targetHours.toLocaleString("es-ES", {
          maximumFractionDigits: 1,
        })} h · ${hours.targetSource === "mesocycle" ? "del bloque" : "del atleta"}`
      : "Sin horas objetivo declaradas";
  const hoursDelta =
    hours.deviationPct != null
      ? { text: formatSignedPct(hours.deviationPct), tone: hoursTone(hours.status) }
      : null;

  /* --- 2. Carga de la semana vs la anterior ------------------------------ */
  const loadValue =
    load.value != null
      ? load.value.toLocaleString("es-ES", { maximumFractionDigits: 0 })
      : "—";
  const loadDelta =
    load.deltaPct != null
      ? { text: formatSignedPct(load.deltaPct), tone: loadDeltaTone(load.deltaPct) }
      : null;
  const loadHint =
    load.unit == null
      ? "Sin carga planificada"
      : load.prevValue != null
        ? `${load.unit} · anterior ${load.prevValue.toLocaleString("es-ES", {
            maximumFractionDigits: 0,
          })}`
        : `${load.unit} planificado · sin semana previa`;

  /* --- 3. Evento -------------------------------------------------------- */
  const eventValue = event
    ? event.isPast
      ? "—"
      : `${event.weeks} sem`
    : "—";
  const eventHint = event
    ? `${event.priority} · ${event.name}${event.isPast ? " (ya disputado)" : ""}`
    : "Sin evento objetivo vinculado";

  /* --- 5. Avisos -------------------------------------------------------- */
  const warningsHint =
    warningsCount > 0 ? "Ver el detalle arriba" : "El motor no ha marcado nada";

  return (
    <section aria-label="Estado del plan" className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <KpiTile
          label={week?.kind === "current" ? "Horas esta semana" : "Horas de la semana"}
          value={hoursValue}
          hint={hoursHint}
          tone={hoursTone(hours.status)}
          delta={hoursDelta}
        />
        <KpiTile
          label="Carga semanal"
          value={loadValue}
          hint={loadHint}
          delta={loadDelta}
        />
        <KpiTile label="Al evento" value={eventValue} hint={eventHint} />
        <KpiTile
          label="Por validar"
          value={pendingValidationCount.toLocaleString("es-ES")}
          hint={
            pendingValidationCount > 0
              ? "Entrenos generados pendientes"
              : "Nada pendiente de validar"
          }
          tone={pendingValidationCount > 0 ? "warn" : "neutral"}
        />
        <KpiTile
          label="Avisos"
          value={warningsCount.toLocaleString("es-ES")}
          hint={warningsHint}
          tone={warningsCount > 0 ? "warn" : "neutral"}
          href={warningsCount > 0 ? "#plan-avisos" : undefined}
        />
      </div>

      {/* Contexto de la semana de referencia: si el plan no ha empezado (o ya
          terminó) las cifras de arriba NO son "esta semana" y hay que decirlo,
          no dejar que se lean como el presente. */}
      {week ? (
        <p className="text-[11px] leading-tight text-muted-foreground">
          Semana{" "}
          <span className="font-mono tabular-nums text-foreground">
            {week.weekNumber}
          </span>{" "}
          · {formatShortDate(week.weekStart)} ·{" "}
          {WEEK_KIND_HINT[week.kind]}
        </p>
      ) : null}

      <MesocycleStrip
        mesocycles={mesocycles}
        currentMesocycleId={currentMesocycleId}
      />
    </section>
  );
}
