"use client";

import * as React from "react";
import { CalendarRange } from "lucide-react";

import { EmptyState } from "./empty-state";

interface EmptyPeriodizationsProps {
  onCreate?: () => void;
  createHref?: string;
}

export function EmptyPeriodizations({
  onCreate,
  createHref,
}: EmptyPeriodizationsProps) {
  return (
    <EmptyState
      icon={<CalendarRange className="size-8 text-muted-foreground" aria-hidden="true" />}
      title="Sin periodizaciones activas"
      description="Para planificar la temporada de un atleta, crea una periodización con fechas, competición objetivo y mesociclos."
      action={
        onCreate
          ? { label: "Nueva periodización", onClick: onCreate }
          : createHref
            ? { label: "Nueva periodización", href: createHref }
            : undefined
      }
      secondaryAction={{ label: "Ver atletas", href: "/athletes" }}
    />
  );
}
