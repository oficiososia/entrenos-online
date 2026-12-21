"use client";

import * as React from "react";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import { classifyTsb } from "@/lib/periodization/coach-metrics";
import { Contador } from "@/components/ui/contador";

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
        <AvisoBoton punto="bg-destructive" cifra={fatigued} tinta="text-destructive" onClick={() => onFilter?.("fatigue")}>
          {fatigued === 1
            ? "1 atleta con fatiga elevada"
            : `${fatigued} atletas con fatiga elevada`}
        </AvisoBoton>
      )}
      {noSync > 0 && (
        <AvisoBoton punto="bg-amber-500" cifra={noSync} tinta="text-aviso" onClick={() => onFilter?.("no-sync")}>
          {noSync === 1
            ? "1 atleta sin sincronizar"
            : `${noSync} atletas sin sincronizar`}
        </AvisoBoton>
      )}
      {missed > 0 && (
        <AvisoBoton punto="bg-orange-500" cifra={missed} tinta="text-meta-ink" onClick={() => onFilter?.("missed")}>
          {missed === 1
            ? "1 atleta con sesiones sin hacer"
            : `${missed} atletas con sesiones sin hacer`}
        </AvisoBoton>
      )}
      {withUnread > 0 && (
        <AvisoBoton punto="bg-amber-500" cifra={withUnread} tinta="text-aviso" onClick={() => onFilter?.("unread-messages")}>
          {withUnread === 1
            ? "1 atleta con mensajes sin leer"
            : `${withUnread} atletas con mensajes sin leer`}
        </AvisoBoton>
      )}
    </div>
  );
}

/**
 * Un aviso del equipo: una píldora blanca de 44 px con la cifra (en la tinta
 * del estado) y su frase al lado, en una sola línea. Antes era una tarjeta de
 * ~90 px de alto por aviso y empujaba la tabla hacia abajo (21-dic-2026). La
 * cifra es solo visual (`aria-hidden`): el nombre accesible sigue siendo la
 * frase de siempre.
 */
function AvisoBoton({
  punto,
  cifra,
  tinta,
  onClick,
  children,
}: {
  punto: string;
  cifra: number;
  tinta: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-card py-1.5 pr-4 pl-3 text-left text-foreground shadow-tarjeta transition-colors hover:bg-accent foco"
    >
      <span className="flex items-center gap-1.5" aria-hidden="true">
        <span className={`size-2 shrink-0 rounded-full ${punto}`} />
        <span className={`font-titulo text-[20px] leading-none font-bold tabular-nums ${tinta}`}><Contador valor={cifra} /></span>
      </span>
      <span className="text-sm text-muted-foreground">{children}</span>
    </button>
  );
}
