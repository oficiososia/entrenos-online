"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LevelBadge } from "@/components/domain/level-badge";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { cn } from "@/lib/utils";

import type { CellAggregate } from "@/lib/library/queries";

interface LibraryCellsViewProps {
  /** Aggregates keyed by discipline code. */
  aggregatesByDiscipline: Record<string, CellAggregate[]>;
  zoneCodesByDiscipline: Record<string, string[]>;
  objectives: Array<{ code: string; name: string; order_index: number }>;
  disciplines: Array<{ code: string; name: string }>;
  cellLevel: number;
  initialDiscipline: string;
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

export function LibraryCellsView({
  aggregatesByDiscipline,
  zoneCodesByDiscipline,
  objectives,
  disciplines,
  cellLevel,
  initialDiscipline,
}: LibraryCellsViewProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const levelHref = (n: number) => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("view", "cells");
    if (n === 5) params.delete("cellLvl");
    else params.set("cellLvl", String(n));
    params.delete("page");
    const q = params.toString();
    return q ? `${pathname}?${q}` : pathname;
  };

  const orderedObjectives = [...objectives].sort(
    (a, b) => a.order_index - b.order_index,
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Level selector */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 py-3">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Nivel seleccionado
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
              const active = n === cellLevel;
              return (
                <Link
                  key={n}
                  href={levelHref(n)}
                  scroll={false}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                      : "opacity-80 hover:opacity-100",
                  )}
                >
                  <LevelBadge n={n} size="sm" />
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue={initialDiscipline}>
        <TabsList>
          {disciplines.map((d) => (
            <TabsTrigger key={d.code} value={d.code}>
              {isDisciplineCode(d.code) ? (
                <DisciplineBadge code={d.code} size="sm" />
              ) : (
                d.name
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        {disciplines.map((d) => {
          const aggregates = aggregatesByDiscipline[d.code] ?? [];
          const zoneCodes = zoneCodesByDiscipline[d.code] ?? [];
          // Build a quick lookup of (zone,obj) -> count.
          const cellMap = new Map<string, CellAggregate>();
          for (const a of aggregates) {
            cellMap.set(`${a.zone_code}::${a.obj_code}`, a);
          }
          return (
            <TabsContent key={d.code} value={d.code} className="mt-3">
              <Card>
                <CardContent className="overflow-x-auto py-3">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th
                          scope="col"
                          className="sticky left-0 z-10 bg-card px-2 py-2 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                        >
                          Zona / Objetivo
                        </th>
                        {orderedObjectives.map((o) => (
                          <th
                            key={o.code}
                            scope="col"
                            className="px-2 py-2 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
                          >
                            {o.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {zoneCodes.map((zoneCode) => (
                        <tr
                          key={zoneCode}
                          className="border-t border-border"
                        >
                          <th
                            scope="row"
                            className="sticky left-0 z-10 bg-card px-2 py-1.5 text-left"
                          >
                            {isZoneCode(zoneCode) ? (
                              <ZoneBadge code={zoneCode} size="sm" />
                            ) : (
                              <span className="font-mono text-xs">
                                {zoneCode}
                              </span>
                            )}
                          </th>
                          {orderedObjectives.map((o) => {
                            const cell = cellMap.get(
                              `${zoneCode}::${o.code}`,
                            );
                            const count = cell?.count ?? 0;
                            return (
                              <td
                                key={o.code}
                                className={cn(
                                  "border-l border-border px-2 py-1.5 align-middle",
                                  count === 0 && "bg-muted/30",
                                )}
                              >
                                {count > 0 ? (
                                  <span className="inline-flex h-6 min-w-[2rem] items-center justify-center rounded-md bg-card px-2 font-mono text-xs font-medium tabular-nums text-foreground ring-1 ring-inset ring-border">
                                    {count}
                                  </span>
                                ) : (
                                  <span className="font-mono text-xs text-muted-foreground/60">
                                    —
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
              <p className="mt-2 text-xs text-muted-foreground">
                Cobertura del catálogo para{" "}
                {isDisciplineCode(d.code) ? d.name : d.code} en nivel{" "}
                <span className="font-mono tabular-nums">{cellLevel}</span>.
              </p>
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}
