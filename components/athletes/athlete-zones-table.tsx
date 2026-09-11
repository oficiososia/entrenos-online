"use client";

import * as React from "react";
import { Check, Loader2, Pencil, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { disciplineLabel } from "@/lib/format";
import { formatZoneRange, type ZoneRange, type ZoneSource } from "@/lib/zones";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import {
  resetZoneOverride,
  upsertZoneOverride,
} from "@/app/(app)/athletes/actions";
import { cn } from "@/lib/utils";

interface DisciplineMeta {
  id: number;
  code: DisciplineCode;
  name: string;
}

interface AthleteZonesTableProps {
  athleteId: string;
  /** Disciplinas a mostrar, en orden (natación, ciclismo, carrera). */
  disciplines: DisciplineMeta[];
  /** Zonas ya calculadas + cascada por Z-back (`getAthleteZones`). */
  zonesByDiscipline: AthleteDisciplineZones[];
}

function isZoneCode(s: string): s is ZoneCode {
  return /^Z[1-8]$/.test(s);
}

/* -------------------------------------------------------------------------- */
/* mm:ss helpers (reutilizan la lógica del thresholds card)                    */
/* -------------------------------------------------------------------------- */

function secondsToMmss(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return "";
  const mm = Math.floor(seconds / 60);
  const ss = Math.round(seconds % 60);
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

function mmssToSeconds(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parts = trimmed.split(":");
  if (parts.length === 1) {
    const onlySec = Number(parts[0]);
    if (!Number.isFinite(onlySec) || onlySec <= 0) return "invalid";
    return Math.round(onlySec);
  }
  if (parts.length !== 2) return "invalid";
  const mm = Number(parts[0]);
  const ss = Number(parts[1]);
  if (
    !Number.isFinite(mm) ||
    !Number.isFinite(ss) ||
    mm < 0 ||
    ss < 0 ||
    ss >= 60
  ) {
    return "invalid";
  }
  const total = Math.round(mm * 60 + ss);
  return total > 0 ? total : "invalid";
}

/* -------------------------------------------------------------------------- */
/* Source chip                                                                 */
/* -------------------------------------------------------------------------- */

const SOURCE_META: Record<ZoneSource, { label: string; className: string }> = {
  level: {
    label: "Nivel",
    className: "bg-muted text-muted-foreground border-border",
  },
  athlete_threshold: {
    label: "Umbral",
    className: "bg-secondary text-secondary-foreground border-border",
  },
  override: {
    label: "Manual",
    className: "bg-foreground text-background border-foreground",
  },
};

function SourceChip({ source }: { source: ZoneSource | undefined }) {
  if (source == null) return null;
  const meta = SOURCE_META[source];
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded border px-1.5 text-[10px] font-medium",
        meta.className,
      )}
    >
      {meta.label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabla                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Tabla de zonas del atleta, EDITABLE por zona. Para cada disciplina con umbral
 * efectivo (nivel o umbral del atleta) muestra las 8 zonas (Z1-Z8) con su rango,
 * un chip de origen y acciones de editar/restablecer. Si no hay umbral ni nivel,
 * invita a definir uno.
 */
export function AthleteZonesTable({
  athleteId,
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
                    <TableHead className="w-[120px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.zones.map((z) => (
                    <ZoneRow
                      key={z.zoneCode}
                      athleteId={athleteId}
                      disciplineId={d.id}
                      disciplineCode={d.code}
                      zone={z}
                    />
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
                Define el umbral o el nivel de {disciplineLabel(d.code)} para ver
                sus zonas.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Fila de zona (con edición inline)                                           */
/* -------------------------------------------------------------------------- */

function ZoneRow({
  athleteId,
  disciplineId,
  disciplineCode,
  zone,
}: {
  athleteId: string;
  disciplineId: number;
  disciplineCode: DisciplineCode;
  zone: ZoneRange;
}) {
  const router = useRouter();
  const isCycling = disciplineCode === "ciclismo";
  const isOverride = zone.source === "override";

  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  // Valores iniciales de los inputs según disciplina.
  // Pace: low = más lento (mayor seg) → mostramos low/high como mm:ss.
  // Ciclismo: low/high en W/kg directos.
  //
  // EL PUNTO DE ESTOS DOS `.toFixed(2)` NO ES UN DESCUIDO: NO LOS PASES A COMA.
  // Sólo alimentan el `value` de los `<Input>` de edición, o sea notación de
  // ENTRADA, no prosa — y `lib/format.ts` dice justo eso de `formatNumber`
  // («sólo para PANTALLA y prosa»). Lo que el entrenador LEE cuando no está
  // editando lo escribe `formatZoneRange` más abajo, que sí va por
  // `formatCyclingPower` → `formatNumber` y sale «3,80 W/kg». Y el parseo de
  // vuelta (`parseValue`) acepta las dos, así que si él teclea coma tampoco se
  // rompe nada.
  const initLow = isCycling ? zone.low.toFixed(2) : secondsToMmss(zone.low);
  const initHigh = isCycling ? zone.high.toFixed(2) : secondsToMmss(zone.high);

  const [lowStr, setLowStr] = React.useState(initLow);
  const [highStr, setHighStr] = React.useState(initHigh);

  function startEdit() {
    setLowStr(initLow);
    setHighStr(initHigh);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
  }

  function parseValue(raw: string): number | "invalid" | null {
    if (isCycling) {
      const trimmed = raw.trim();
      if (trimmed === "") return null;
      const n = Number.parseFloat(trimmed.replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) return "invalid";
      return n;
    }
    return mmssToSeconds(raw);
  }

  async function handleSave() {
    if (saving) return;

    const low = parseValue(lowStr);
    const high = parseValue(highStr);

    if (low === "invalid" || high === "invalid" || low == null || high == null) {
      toast.error(
        isCycling
          // Con COMA: `parseValue` ya acepta ambas (hace .replace(",", ".")).
          ? "Valores no válidos. Usa decimales en W/kg, p.ej. 3,80."
          : 'Valores no válidos. Usa el formato "m:ss", p.ej. 4:05.',
      );
      return;
    }

    // Coherencia low/high según disciplina:
    //  - ciclismo: low < high (W/kg).
    //  - pace: low = más lento (mayor seg) >= high = más rápido (menor seg).
    if (isCycling) {
      if (low >= high) {
        toast.error("El extremo bajo debe ser menor que el alto (W/kg).");
        return;
      }
    } else if (low < high) {
      toast.error(
        "El extremo lento debe ser igual o mayor (más segundos) que el rápido.",
      );
      return;
    }

    setSaving(true);
    try {
      const res = await upsertZoneOverride({
        athleteId,
        disciplineId,
        zoneCode: zone.zoneCode,
        lowValue: low,
        highValue: high,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Zona ${zone.zoneCode} guardada.`);
      setEditing(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    if (resetting) return;
    setResetting(true);
    try {
      const res = await resetZoneOverride({
        athleteId,
        disciplineId,
        zoneCode: zone.zoneCode,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Zona ${zone.zoneCode} restablecida.`);
      setEditing(false);
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  const placeholder = isCycling ? "3.80" : "4:05";
  const inputMode = isCycling ? "decimal" : "numeric";

  return (
    <TableRow>
      <TableCell>
        {isZoneCode(zone.zoneCode) ? (
          <ZoneBadge code={zone.zoneCode} size="sm" />
        ) : (
          <span className="font-mono text-xs">{zone.zoneCode}</span>
        )}
      </TableCell>
      <TableCell className="text-sm text-foreground">
        <div className="flex items-center gap-2">
          <span>{zone.label}</span>
          <SourceChip source={zone.source} />
        </div>
      </TableCell>

      {editing ? (
        <TableCell colSpan={2}>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <Input
              value={isCycling ? lowStr : highStr}
              onChange={(e) =>
                isCycling
                  ? setLowStr(e.target.value)
                  : setHighStr(e.target.value)
              }
              inputMode={inputMode}
              placeholder={placeholder}
              aria-label={isCycling ? "Mínimo" : "Más rápido"}
              className="h-8 w-20 font-mono tabular-nums"
            />
            <span className="text-muted-foreground">–</span>
            <Input
              value={isCycling ? highStr : lowStr}
              onChange={(e) =>
                isCycling
                  ? setHighStr(e.target.value)
                  : setLowStr(e.target.value)
              }
              inputMode={inputMode}
              placeholder={placeholder}
              aria-label={isCycling ? "Máximo" : "Más lento"}
              className="h-8 w-20 font-mono tabular-nums"
            />
            <Button
              type="button"
              size="icon"
              variant="default"
              className="size-8"
              onClick={() => void handleSave()}
              disabled={saving}
              aria-label="Guardar zona"
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8"
              onClick={cancelEdit}
              disabled={saving}
              aria-label="Cancelar"
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </TableCell>
      ) : (
        <>
          <TableCell className="text-right font-mono tabular-nums text-foreground">
            {formatZoneRange(zone, disciplineCode)}
          </TableCell>
          <TableCell>
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                onClick={startEdit}
                aria-label={`Editar zona ${zone.zoneCode}`}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
              </Button>
              {isOverride ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  onClick={() => void handleReset()}
                  disabled={resetting}
                  aria-label={`Restablecer zona ${zone.zoneCode}`}
                  title="Restablecer al cálculo automático"
                >
                  {resetting ? (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  )}
                </Button>
              ) : null}
            </div>
          </TableCell>
        </>
      )}
    </TableRow>
  );
}
