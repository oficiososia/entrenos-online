"use client";

import * as React from "react";
import { Boxes } from "lucide-react";

import { EmptyState } from "@/components/empty-states/empty-state";
import { EmptySearch } from "@/components/empty-states/empty-search";
import { WorkoutBlockCard } from "./workout-block-card";
import type { SidebarTipo } from "@/lib/library/types";

interface VariationRow {
  id: number;
  description: string;
  variation_index: number;
}

interface BlockRow {
  id: number;
  notes: string | null;
  structure: unknown;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  discipline_id: number;
  disciplines: { code: string; name: string } | Array<{ code: string; name: string }> | null;
  owner_user_id: string | null;
  workouts: VariationRow[];
}

const TIPO_PLURAL: Record<SidebarTipo, string> = {
  block: "bloques",
  warmup: "calentamientos",
  cooldown: "cooldowns",
  session: "sesiones sueltas",
};

interface LibraryMyBlocksGridProps {
  blocks: BlockRow[];
  hasActiveFilters: boolean;
  clearHref: string;
  tipo?: SidebarTipo;
}

export function LibraryMyBlocksGrid({
  blocks,
  hasActiveFilters,
  clearHref,
  tipo = "block",
}: LibraryMyBlocksGridProps) {
  const plural = TIPO_PLURAL[tipo];

  if (blocks.length === 0) {
    if (hasActiveFilters) {
      return (
        <EmptySearch
          description="Ningún bloque propio o canónico coincide con los filtros."
          clearHref={clearHref}
        />
      );
    }
    return (
      <EmptyState
        icon={
          <Boxes
            className="size-8 text-muted-foreground"
            aria-hidden="true"
          />
        }
        title={`Aún no hay ${plural}. Crea uno.`}
        description="Crea uno nuevo desde +Nuevo ▼."
        action={{ label: "Nuevo Bloque", href: "/library/new?kind=main_block" }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Bloques de entrenamiento agrupados con sus variaciones.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {blocks.map((block) => {
          const disc = block.disciplines
            ? Array.isArray(block.disciplines)
              ? block.disciplines[0] ?? null
              : block.disciplines
            : null;
          return (
            <WorkoutBlockCard key={block.id} block={block} discipline={disc} />
          );
        })}
      </div>
    </div>
  );
}
