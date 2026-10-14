"use client";

import * as React from "react";
import { Users } from "lucide-react";

import { EmptyState } from "./empty-state";

interface EmptyAthletesProps {
  onCreate: () => void;
}

export function EmptyAthletes({ onCreate }: EmptyAthletesProps) {
  return (
    <EmptyState
      icon={<Users className="size-8 text-muted-foreground" aria-hidden="true" />}
      title="Aún no tienes atletas"
      action={{ label: "Crear atleta", onClick: onCreate }}
    />
  );
}
