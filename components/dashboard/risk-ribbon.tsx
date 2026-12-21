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
  /** El aviso que filtra ahora la tabla (se ve pulsado). */
  activo?: RiskCondition | null;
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
  activo = null,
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
      className="flex flex-wrap items-center gap-1.5"
    >
      {fatigued > 0 && (
        <AvisoBoton punto="bg-destructive" cifra={fatigued} tinta="text-destructive" pulsado={activo === "fatigue"} onClick={() => onFilter?.("fatigue")}>
          {fatigued === 1
            ? "1 atleta con fatiga elevada"
            : `${fatigued} atletas con fatiga elevada`}
        </AvisoBoton>
      )}
      {noSync > 0 && (
        <AvisoBoton punto="bg-amber-500" cifra={noSync} tinta="text-aviso" pulsado={activo === "no-sync"} onClick={() => onFilter?.("no-sync")}>
          {noSync === 1
            ? "1 atleta sin sincronizar"
            : `${noSync} atletas sin sincronizar`}
        </AvisoBoton>
      )}
      {missed > 0 && (
        <AvisoBoton punto="bg-orange-500" cifra={missed} tinta="text-meta-ink" pulsado={activo === "missed"} onClick={() => onFilter?.("missed")}>
          {missed === 1
            ? "1 atleta con sesiones sin hacer"
            : `${missed} atletas con sesiones sin hacer`}
        </AvisoBoton>
      )}
      {withUnread > 0 && (
        <AvisoBoton punto="bg-amber-500" cifra={withUnread} tinta="text-aviso" pulsado={activo === "unread-messages"} onClick={() => onFilter?.("unread-messages")}>
          {withUnread === 1
            ? "1 atleta con mensajes sin leer"
            : `${withUnread} atletas con mensajes sin leer`}
        </AvisoBoton>
      )}
    </div>
  );
}

/**
 * Un aviso del equipo: una pastilla de la barra de «Mis atletas», con la cifra
 * (en la tinta del estado) y su frase al lado, en una sola línea. Antes iba en
 * una fila propia encima de la tarjeta (pulido 21-dic-2026); pulsada, filtra la
 * tabla y se ve hundida. La cifra es solo visual (`aria-hidden`): el nombre
 * accesible sigue siendo la frase de siempre.
 */
function AvisoBoton({
  punto,
  cifra,
  tinta,
  pulsado,
  onClick,
  children,
}: {
  punto: string;
  cifra: number;
  tinta: string;
  pulsado: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pulsado}
      className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-full py-1 pr-3 pl-2.5 text-left text-foreground transition-colors foco active:scale-[0.98] pointer-coarse:h-11 ${
        pulsado ? "bg-card shadow-[0_1px_3px_rgb(0_0_0/0.12)] ring-1 ring-border" : "bg-secondary hover:bg-muted"
      }`}
    >
      <span className="flex items-center gap-1.5" aria-hidden="true">
        <span className={`size-1.5 shrink-0 rounded-full ${punto}`} />
        <span className={`font-titulo text-[15px] leading-none font-bold tabular-nums ${tinta}`}><Contador valor={cifra} /></span>
      </span>
      <span className="text-[13px] text-muted-foreground">{children}</span>
    </button>
  );
}
