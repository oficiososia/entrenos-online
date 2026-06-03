"use client";

import * as React from "react";
import { SearchX } from "lucide-react";

import { EmptyState } from "./empty-state";

interface EmptySearchProps {
  description?: string;
  onClear?: () => void;
  clearHref?: string;
  clearLabel?: string;
}

export function EmptySearch({
  description = "Ningún resultado coincide con los filtros actuales.",
  onClear,
  clearHref,
  clearLabel = "Limpiar filtros",
}: EmptySearchProps) {
  return (
    <EmptyState
      icon={<SearchX className="size-8 text-muted-foreground" aria-hidden="true" />}
      title="Sin resultados"
      description={description}
      action={
        onClear
          ? { label: clearLabel, onClick: onClear }
          : clearHref
            ? { label: clearLabel, href: clearHref }
            : undefined
      }
    />
  );
}
