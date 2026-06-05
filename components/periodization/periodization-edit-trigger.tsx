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

interface PeriodizationEditTriggerProps {
  id: string;
  defaultValues: {
    name: string;
    start_date: string;
    end_date: string;
    target_event: string | null;
    notes: string | null;
    event_type: string | null;
    event_date: string | null;
    methodology_id?: string | null;
  };
  methodologies: MethodologyListItem[];
  /** null → show missing-card; string → show active-badge */
  activeMethodologyName: string | null;
}

export function PeriodizationEditTrigger({
  id,
  defaultValues,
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
        defaultValues={defaultValues}
        methodologies={methodologies}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </>
  );
}
