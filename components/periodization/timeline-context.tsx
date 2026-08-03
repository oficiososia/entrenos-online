"use client";

import * as React from "react";

import type { AssignmentRow } from "@/lib/periodization/queries";

interface TimelineContextValue {
  openAddSheet: (microcycleId: string, date: string) => void;
  openDetailSheet: (assignment: AssignmentRow) => void;
  /**
   * Id of the assignment currently mid-move (dropped on a new day, awaiting
   * the `moveAssignment` server round-trip) — `null` when nothing is moving.
   * `AssignmentCard` reads this to render itself semi-transparent/pending
   * without needing the id threaded as a prop through `MicrocycleGrid` →
   * `DayCell` (Fase 0 drag&drop, docs/specs/autoria-directa-entrenador/diagnostico.md § 2C).
   */
  movingAssignmentId: string | null;
  /**
   * Mapa `assignment_id -> nº de mensajes del atleta SIN LEER` del plan
   * (F0 de docs/specs/comunicacion-coach-atleta/spec.md). Viaja por contexto y
   * no por props para no atravesar `MicrocycleGrid` → `DayCell` →
   * `AssignmentCard` con un dato que solo consume la hoja — exactamente el
   * mismo motivo por el que `movingAssignmentId` vive aquí.
   *
   * `{}` cuando la migración todavía no está aplicada: la tarjeta se pinta
   * igual que antes de la feature.
   */
  unreadByAssignment: Record<string, number>;
}

const TimelineContext = React.createContext<TimelineContextValue | null>(null);

export function TimelineProvider({
  value,
  children,
}: {
  value: TimelineContextValue;
  children: React.ReactNode;
}) {
  return (
    <TimelineContext.Provider value={value}>
      {children}
    </TimelineContext.Provider>
  );
}

export function useTimeline(): TimelineContextValue {
  const ctx = React.useContext(TimelineContext);
  if (!ctx) {
    throw new Error("useTimeline must be used within TimelineProvider");
  }
  return ctx;
}
