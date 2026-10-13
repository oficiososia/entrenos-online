"use client";

import * as React from "react";
import { AlertTriangle, WifiOff, CalendarX, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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

/**
 * SOLO el rótulo del badge — quién entra en el recuento lo decide `classifyTsb`,
 * nunca este texto. Se escribe aquí porque `coach-metrics.ts` no exporta el
 * límite; si alguna vez lo mueve, este caption es lo único que hay que tocar
 * (antes había además DOS comparaciones `-25` que sí cambiaban el resultado).
 */
const FATIGUE_CAPTION = "TSB ≤ -20";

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
        <button
          type="button"
          onClick={() => onFilter?.("fatigue")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-destructive/10 px-3 py-1 pointer-coarse:min-h-11 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30"
        >
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
          {fatigued === 1
            ? "1 atleta con fatiga elevada"
            : `${fatigued} atletas con fatiga elevada`}{" "}
          <Badge variant="destructive" className="ml-0.5 text-[10px]">
            {FATIGUE_CAPTION}
          </Badge>
        </button>
      )}
      {noSync > 0 && (
        <button
          type="button"
          onClick={() => onFilter?.("no-sync")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 pointer-coarse:min-h-11 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
        >
          <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
          {noSync === 1
            ? "1 atleta sin actividades"
            : `${noSync} atletas sin actividades`}{" "}
          <span className="opacity-70">+{NO_SYNC_DAYS}d</span>
        </button>
      )}
      {missed > 0 && (
        <button
          type="button"
          onClick={() => onFilter?.("missed")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-orange-500/10 px-3 py-1 pointer-coarse:min-h-11 text-xs font-medium text-orange-700 transition-colors hover:bg-orange-500/20 dark:text-orange-400"
        >
          <CalendarX className="size-3.5 shrink-0" aria-hidden="true" />
          {missed === 1
            ? "1 atleta con sesiones sin hacer"
            : `${missed} atletas con sesiones sin hacer`}
        </button>
      )}
      {withUnread > 0 && (
        <button
          type="button"
          onClick={() => onFilter?.("unread-messages")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 pointer-coarse:min-h-11 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
        >
          <MessageSquare className="size-3.5 shrink-0" aria-hidden="true" />
          {withUnread === 1
            ? "1 atleta con mensajes sin leer"
            : `${withUnread} atletas con mensajes sin leer`}
        </button>
      )}
    </div>
  );
}
