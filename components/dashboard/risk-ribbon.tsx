"use client";

import * as React from "react";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import { classifyTsb } from "@/lib/periodization/coach-metrics";

interface RiskRibbonProps {
  rows: AthleteRosterRow[];
  onFilter?: (condition: RiskCondition) => void;
  /**
   * Mensajes sin leer por atleta (F0 de
   * docs/specs/comunicacion-coach-atleta/spec.md). Vacío = sin migración
   * aplicada o sin mensajes: el 4º pill simplemente no se pinta.
   */
  unreadByAthlete?: Record<string, number>;
}

export type RiskCondition = "fatigue" | "no-sync" | "missed" | "unread-messages";

/**
 * Días sin sincronizar a partir de los cuales avisamos. EXPORTADO a propósito:
 * la tabla del roster lo tenía hardcodeado como un `7` suelto y `risk-signals.ts`
 * mantiene un espejo documentado. Una sola fuente para lo que se pueda.
 */
export const NO_SYNC_DAYS = 7;

const EMPTY_UNREAD: Record<string, number> = {};

export function RiskRibbon({
  rows,
  onFilter,
  unreadByAthlete = EMPTY_UNREAD,
}: RiskRibbonProps) {
  // `classifyTsb` es la regla CANÓNICA de fatiga (`lib/periodization/coach-metrics.ts`,
  // pura y con test): TSB <= -20. Este pill tenía su propio umbral `-25`, así
  // que un atleta con TSB -22 recibía el chip rojo de fatiga en su fila —que
  // sale de `risk-signals.ts` → `classifyTsb`— pero NO se contaba aquí, y al
  // pulsar el pill DESAPARECÍA de la tabla. Tres umbrales para una sola idea.
  const fatigued = rows.filter(
    (r) => r.tsbNow !== null && classifyTsb(r.tsbNow) === "fatiga",
  ).length;
  const noSync = rows.filter(
    (r) => r.daysSinceSync !== null && r.daysSinceSync > NO_SYNC_DAYS,
  ).length;
  const missed = rows.filter((r) => r.missedThisWeek > 0).length;
  // Se cuentan ATLETAS con mensajes sin leer (no mensajes): mismo lenguaje que
  // los otros tres pills. Y en BACKLOG acumulado, no "desde ayer" — así sigue
  // siendo cierto aunque el coach no entre a diario.
  const withUnread = rows.filter((r) => (unreadByAthlete[r.id] ?? 0) > 0).length;

  if (fatigued === 0 && noSync === 0 && missed === 0 && withUnread === 0)
    return null;

  return (
    <div
      role="alert"
      aria-label="Alertas del equipo"
      className="flex flex-wrap gap-2"
    >
      {fatigued > 0 && (
        <AvisoBoton punto="bg-destructive" onClick={() => onFilter?.("fatigue")}>
          {fatigued === 1
            ? "1 atleta con fatiga elevada"
            : `${fatigued} atletas con fatiga elevada`}
        </AvisoBoton>
      )}
      {noSync > 0 && (
        <AvisoBoton punto="bg-amber-500" onClick={() => onFilter?.("no-sync")}>
          {noSync === 1
            ? "1 atleta sin actividades"
            : `${noSync} atletas sin actividades`}
        </AvisoBoton>
      )}
      {missed > 0 && (
        <AvisoBoton punto="bg-orange-500" onClick={() => onFilter?.("missed")}>
          {missed === 1
            ? "1 atleta con sesiones sin hacer"
            : `${missed} atletas con sesiones sin hacer`}
        </AvisoBoton>
      )}
      {withUnread > 0 && (
        <AvisoBoton punto="bg-amber-500" onClick={() => onFilter?.("unread-messages")}>
          {withUnread === 1
            ? "1 atleta con mensajes sin leer"
            : `${withUnread} atletas con mensajes sin leer`}
        </AvisoBoton>
      )}
    </div>
  );
}

/** Un aviso del equipo: botón de borde 1 px con el punto del color del estado. */
function AvisoBoton({
  punto,
  onClick,
  children,
}: {
  punto: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
    >
      <span className={`size-2 shrink-0 rounded-full ${punto}`} aria-hidden="true" />
      {children}
    </button>
  );
}
