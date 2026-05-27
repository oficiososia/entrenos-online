"use client";

import * as React from "react";

import type { AssignmentRow } from "@/lib/periodization/queries";

interface TimelineContextValue {
  openAddSheet: (microcycleId: string, date: string) => void;
  openDetailSheet: (assignment: AssignmentRow) => void;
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
