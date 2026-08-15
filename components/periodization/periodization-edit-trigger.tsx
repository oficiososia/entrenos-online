"use client";

/**
 * Thin client wrapper that owns the `editOpen` state so both the
 * MethodologyHeroCard CTA and the EditPeriodizationDialog can share it.
 *
 * Rendered server-side as part of the page; only the interactive bits
 * (hero card + dialog) are hydrated.
 */

import * as React from "react";

import { EditPeriodizationDialog } from "./edit-periodization-dialog";
import {
  MethodologyActiveBadge,
  MethodologyMissingCard,
} from "./methodology-hero-card";
import type { MethodologyListItem } from "@/lib/methodologies/queries";
import type { GoalPriority, GoalDistance, GoalSport } from "@/lib/periodization/goal-events-queries";

interface PeriodizationEditTriggerProps {
  id: string;
  athleteId: string;
  defaultValues: {
    name: string;
    start_date: string;
    end_date: string;
    target_event: string | null;
    notes: string | null;
    /** Ver EditPeriodizationDialogProps.defaultValues.preferences_text. */
    preferences_text?: string | null;
    event_type: string | null;
    event_date: string | null;
    methodology_id?: string | null;
  };
  linkedGoalEvent?: {
    event_date: string;
    name: string;
    priority: GoalPriority;
    sport: GoalSport | null;
    distance: GoalDistance | null;
  } | null;
  methodologies: MethodologyListItem[];
  /** null → show missing-card; string → show active-badge */
  activeMethodologyName: string | null;
}

export function PeriodizationEditTrigger({
  id,
  athleteId,
  defaultValues,
  linkedGoalEvent,
  methodologies,
  activeMethodologyName,
}: PeriodizationEditTriggerProps) {
  const [editOpen, setEditOpen] = React.useState(false);

  return (
    <>
      {/* Methodology hero / badge */}
      {activeMethodologyName === null ? (
        <MethodologyMissingCard onAssignClick={() => setEditOpen(true)} />
      ) : (
        <MethodologyActiveBadge
          name={activeMethodologyName}
          onChangeClick={() => setEditOpen(true)}
        />
      )}

      {/* Controlled dialog — no visible trigger rendered here; opened
          programmatically from the hero card / badge above */}
      <EditPeriodizationDialog
        id={id}
        athleteId={athleteId}
        defaultValues={defaultValues}
        linkedGoalEvent={linkedGoalEvent}
        methodologies={methodologies}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </>
  );
}
