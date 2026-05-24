"use client";

import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { formatDuration, formatVolume } from "@/lib/format";

export interface WorkoutDetail {
  id: number;
  variation_index: number;
  description: string;
  block_id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
  /** Total number of variations within this block (optional). */
  variation_total?: number;
}

interface WorkoutDetailSheetProps {
  workout: WorkoutDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
const KNOWN_ZONE_CODES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);

function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}
function isZoneCode(value: string): value is ZoneCode {
  return KNOWN_ZONE_CODES.has(value as ZoneCode);
}

export function WorkoutDetailSheet({
  workout,
  open,
  onOpenChange,
}: WorkoutDetailSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md md:max-w-lg lg:max-w-xl"
      >
        {workout ? (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                {isDisciplineCode(workout.disc_code) ? (
                  <DisciplineBadge code={workout.disc_code} size="sm" />
                ) : null}
                {isZoneCode(workout.zone_code) ? (
                  <ZoneBadge code={workout.zone_code} size="sm" />
                ) : null}
                <LevelBadge n={workout.level_n} size="sm" />
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {workout.obj_name}
                </span>
              </div>
              <SheetTitle>
                Variación #{workout.variation_index}
                {workout.variation_total ? (
                  <span className="ml-1 font-mono text-sm tabular-nums text-muted-foreground">
                    de {workout.variation_total}
                  </span>
                ) : null}
              </SheetTitle>
              <SheetDescription>
                Workout #{workout.id} · bloque #{workout.block_id}
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-4 px-4">
              <Separator />

              {/* Description */}
              <section className="flex flex-col gap-1.5">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Descripción
                </h3>
                <pre className="whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-foreground">
                  {workout.description}
                </pre>
              </section>

              {/* Target */}
              <section className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1 rounded-md border border-border bg-card p-3">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Duración objetivo
                  </span>
                  <span className="font-mono text-lg tabular-nums text-foreground">
                    {formatDuration(workout.target_duration_seconds)}
                  </span>
                </div>
                <div className="flex flex-col gap-1 rounded-md border border-border bg-card p-3">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Volumen objetivo
                  </span>
                  <span className="font-mono text-lg tabular-nums text-foreground">
                    {formatVolume(workout.target_volume_meters)}
                  </span>
                </div>
              </section>

              {/* Notes */}
              {workout.notes ? (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Notas del bloque
                  </h3>
                  <p className="text-sm text-foreground">{workout.notes}</p>
                </section>
              ) : null}
            </div>

            <SheetFooter>
              <TooltipProvider>
                <div className="flex flex-wrap items-center gap-2">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button variant="outline" size="sm" disabled>
                          <Pencil aria-hidden="true" />
                          Editar
                        </Button>
                      }
                    />
                    <TooltipContent>Próximamente (Fase 4)</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button variant="destructive" size="sm" disabled>
                          <Trash2 aria-hidden="true" />
                          Eliminar
                        </Button>
                      }
                    />
                    <TooltipContent>Próximamente (Fase 4)</TooltipContent>
                  </Tooltip>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpenChange(false)}
                    className="ml-auto"
                  >
                    Cerrar
                  </Button>
                </div>
              </TooltipProvider>
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
