import * as React from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { disciplineLabel } from "@/lib/format";
import { formatZoneRange } from "@/lib/zones";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";

interface DisciplineMeta {
  id: number;
  code: DisciplineCode;
  name: string;
}

interface AthleteZonesTableProps {
  /** Disciplinas a mostrar, en orden (natación, ciclismo, carrera). */
  disciplines: DisciplineMeta[];
  /** Zonas ya calculadas por Z-back (`getAthleteZones`). */
  zonesByDiscipline: AthleteDisciplineZones[];
}

function isZoneCode(s: string): s is ZoneCode {
  return /^Z[1-8]$/.test(s);
}

/**
 * Tabla de zonas calculadas del atleta. Para cada disciplina con umbral
 * muestra las 8 zonas (Z1-Z8) con su rango real. Si una disciplina no tiene
 * umbral, invita a definirlo.
 */
export function AthleteZonesTable({
  disciplines,
  zonesByDiscipline,
}: AthleteZonesTableProps) {
  const byDisciplineId = new Map<number, AthleteDisciplineZones>();
  for (const z of zonesByDiscipline) {
    byDisciplineId.set(z.disciplineId, z);
  }

  return (
    <div className="flex flex-col gap-5">
      {disciplines.map((d) => {
        const data = byDisciplineId.get(d.id);
        const hasZones = data != null && data.zones.length > 0;

        return (
          <div key={d.id} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <DisciplineBadge code={d.code} size="sm" />
            </div>

            {hasZones ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[64px]">Zona</TableHead>
                    <TableHead>Intensidad</TableHead>
                    <TableHead className="text-right">Rango</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.zones.map((z) => (
                    <TableRow key={z.zoneCode}>
                      <TableCell>
                        {isZoneCode(z.zoneCode) ? (
                          <ZoneBadge code={z.zoneCode} size="sm" />
                        ) : (
                          <span className="font-mono text-xs">
                            {z.zoneCode}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-foreground">
                        {z.label}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-foreground">
                        {formatZoneRange(z, d.code)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
                Define el umbral de {disciplineLabel(d.code)} para ver sus zonas.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
