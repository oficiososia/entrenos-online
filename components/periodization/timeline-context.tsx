"use client";

import * as React from "react";

import type { AssignmentRow } from "@/lib/periodization/queries";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import type { MarcaDelGrupo } from "@/lib/grupos/plan-del-grupo-queries";

interface TimelineContextValue {
  openAddSheet: (microcycleId: string, date: string) => void;
  /**
   * El «＋» de un día: abre el panel del hueco (panel-del-hueco.tsx) con las
   * sugerencias de su biblioteca y el buscador. Es la ÚNICA puerta para añadir
   * desde la vista de semanas; «Más opciones…» lleva desde ahí al sheet clásico.
   */
  openHueco: (microcycleId: string, date: string) => void;
  /** El hueco abierto ahora (para marcar la celda), o `null`. */
  huecoAbierto: { microcycleId: string; date: string } | null;
  /**
   * Lo HECHO de cada sesión (actividad de Strava emparejada), por id. Viaja
   * por contexto por el mismo motivo que `unreadByAssignment`: solo lo pinta
   * la tarjeta. `{}` = nada emparejado (o no se pudo leer).
   */
  hechoPorAsignacion: Record<string, ActividadHecha>;
  /** Plan de la vista (para «Quitar» con deshacer desde la tarjeta). */
  periodizationId: string;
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
  /**
   * PLAN DEL GRUPO: de cada sesión que viene del plan del grupo, su marca
   * («Del grupo», «Cambiado por ti», «Conflicto», «Revisar»). Por contexto,
   * por el mismo motivo que los dos de arriba. Opcional: `{}`/ausente = el
   * plan no recibe el de un grupo y la tarjeta se pinta como siempre.
   */
  grupoPorAsignacion?: Record<string, MarcaDelGrupo>;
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
