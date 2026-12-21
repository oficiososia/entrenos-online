"use client";

import * as React from "react";
import { Check, Loader2, Pencil, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { formatZoneRange, type ZoneRange, type ZoneSource } from "@/lib/zones";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import {
  resetZoneOverride,
  upsertZoneOverride,
} from "@/app/(app)/athletes/actions";
import { cn } from "@/lib/utils";
import { isZoneCode } from "@/lib/workouts/codigos";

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
  // La misma palabra que la tarjeta de umbrales (`etiquetaDeFuente` en
  // lib/athletes/threshold-proposals.ts): un concepto, una palabra.
  athlete_threshold: {
    label: "Propio",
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
        "inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-medium",
        meta.className,
      )}
    >
      {meta.label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Matriz                                                                      */
/* -------------------------------------------------------------------------- */

/** El origen que manda en una columna: el más repetido entre sus zonas SIN contar los manuales. */
function origenDeColumna(zones: ZoneRange[]): ZoneSource | undefined {
  const cuenta = new Map<ZoneSource, number>();
  for (const z of zones) {
    if (z.source == null || z.source === "override") continue;
    cuenta.set(z.source, (cuenta.get(z.source) ?? 0) + 1);
  }
  let mejor: ZoneSource | undefined;
  let max = 0;
  for (const [src, n] of cuenta) {
    if (n > max) {
      mejor = src;
      max = n;
    }
  }
  return mejor;
}

/**
 * Zonas del atleta como MATRIZ: una fila por zona (Z1-Z8) y una columna por
 * disciplina (natación, ciclismo, carrera), cada celda con su rango. Antes era
 * una tabla larga por disciplina (24 filas con chip y lápiz cada una).
 *
 * El origen del rango («Umbral» / «Nivel») va UNA vez en la cabecera de la
 * columna; en la celda solo aparece cuando difiere de ese (un «Manual»). Cada
 * celda es un botón de 44 px que abre el editor de ESA zona — override a mano,
 * con «restablecer» si ya lo era. Sin umbral ni nivel, la columna lo dice y
 * sus celdas quedan en «—».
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

  // Las filas son las zonas, en el orden en que las trae la primera disciplina
  // que las tenga; el nombre de la zona, el primero que aparezca.
  const filas: { zoneCode: string; label: string }[] = [];
  for (const d of disciplines) {
    for (const z of byDisciplineId.get(d.id)?.zones ?? []) {
      if (!filas.some((f) => f.zoneCode === z.zoneCode)) {
        filas.push({ zoneCode: z.zoneCode, label: z.label });
      }
    }
  }

  const columnas = disciplines.map((d) => {
    const datos = byDisciplineId.get(d.id);
    const zones = datos?.zones ?? [];
    return {
      d,
      zones,
      origen: origenDeColumna(zones),
      wkgZones: datos?.wkgZones ?? [],
      pesoKg: datos?.bodyWeightKg ?? null,
    };
  });

  return (
    <div className="max-w-[1040px] overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="w-[11rem] pb-2 text-left text-xs font-medium text-muted-foreground">
              Zona
            </th>
            {columnas.map(({ d, zones, origen }) => (
              <th key={d.id} className="pb-2 text-left font-normal">
                <div className="flex items-center gap-2">
                  <DisciplineBadge code={d.code} size="sm" />
                  {zones.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      sin umbral ni nivel
                    </span>
                  ) : (
                    <SourceChip source={origen} />
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila) => (
            <tr key={fila.zoneCode} className="group/fila">
              <td className="border-t border-border pr-2">
                <div className="flex h-11 items-center gap-2 md:h-10 pointer-coarse:h-11">
                  {isZoneCode(fila.zoneCode) ? (
                    <ZoneBadge code={fila.zoneCode} size="sm" />
                  ) : (
                    <span className="font-mono text-xs">{fila.zoneCode}</span>
                  )}
                  <span className="truncate text-foreground">{fila.label}</span>
                </div>
              </td>
              {columnas.map(({ d, zones, origen, wkgZones, pesoKg }) => {
                const zone = zones.find((z) => z.zoneCode === fila.zoneCode);
                const wkg = wkgZones.find((z) => z.zoneCode === fila.zoneCode);
                return (
                  <td key={d.id} className="border-t border-border pr-2">
                    {zone ? (
                      <ZoneCell
                        athleteId={athleteId}
                        disciplineId={d.id}
                        disciplineCode={d.code}
                        zone={zone}
                        wkgZone={wkg ?? null}
                        pesoKg={pesoKg}
                        origenColumna={origen}
                      />
                    ) : (
                      <span className="flex h-11 items-center text-muted-foreground md:h-10 pointer-coarse:h-11">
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
    </div>
  );
}

/** Vatios → W/kg para guardar un retoque (4 decimales: el error es de ~0,05 W). */
function aWkg(vatios: number, pesoKg: number): number {
  return Math.round((vatios / pesoKg) * 10_000) / 10_000;
}

/* -------------------------------------------------------------------------- */
/* Celda de zona (con edición en popover)                                      */
/* -------------------------------------------------------------------------- */

function ZoneCell({
  athleteId,
  disciplineId,
  disciplineCode,
  zone,
  wkgZone,
  pesoKg,
  origenColumna,
}: {
  athleteId: string;
  disciplineId: number;
  disciplineCode: DisciplineCode;
  zone: ZoneRange;
  /** La misma zona en W/kg (dato secundario de bici; solo si hay peso). */
  wkgZone: ZoneRange | null;
  /** Peso del atleta: los retoques de bici se guardan en W/kg. */
  pesoKg: number | null;
  origenColumna: ZoneSource | undefined;
}) {
  const router = useRouter();
  const isCycling = disciplineCode === "ciclismo";
  // La bici va en VATIOS (`unit: "W"`); solo cae a W/kg si no hay FTP en W.
  const enVatios = isCycling && zone.unit === "W";
  const isOverride = zone.source === "override";

  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  // Valores iniciales de los inputs según disciplina.
  // Pace: low = más lento (mayor seg) → mostramos low/high como mm:ss.
  // Ciclismo: low/high en vatios (o en W/kg si la zona viene en esa moneda).
  //
  // EL PUNTO DE ESTOS DOS `.toFixed(2)` NO ES UN DESCUIDO: NO LOS PASES A COMA.
  // Sólo alimentan el `value` de los `<Input>` de edición, o sea notación de
  // ENTRADA, no prosa — y `lib/format.ts` dice justo eso de `formatNumber`
  // («sólo para PANTALLA y prosa»). Lo que el entrenador LEE cuando no está
  // editando lo escribe `formatZoneRange` más abajo, que sí va por
  // `formatCyclingPower` → `formatNumber` y sale «3,80 W/kg». Y el parseo de
  // vuelta (`parseValue`) acepta las dos, así que si él teclea coma tampoco se
  // rompe nada.
  const decimalesBici = enVatios ? 0 : 2;
  const initLow = isCycling
    ? zone.low.toFixed(decimalesBici)
    : secondsToMmss(zone.low);
  const initHigh = isCycling
    ? zone.high.toFixed(decimalesBici)
    : secondsToMmss(zone.high);

  const [lowStr, setLowStr] = React.useState(initLow);
  const [highStr, setHighStr] = React.useState(initHigh);

  function handleOpenChange(next: boolean) {
    if (next) {
      setLowStr(initLow);
      setHighStr(initHigh);
    }
    setOpen(next);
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
          ? enVatios
            ? "Valores no válidos. Usa vatios, p.ej. 250."
            : "Valores no válidos. Usa decimales en W/kg, p.ej. 3,80."
          : 'Valores no válidos. Usa el formato "m:ss", p.ej. 4:05.',
      );
      return;
    }

    // Coherencia low/high según disciplina:
    //  - ciclismo: low < high (W/kg).
    //  - pace: low = más lento (mayor seg) >= high = más rápido (menor seg).
    if (isCycling) {
      if (low >= high) {
        toast.error(
          `El extremo bajo debe ser menor que el alto (${enVatios ? "W" : "W/kg"}).`,
        );
        return;
      }
      if (enVatios && pesoKg == null) {
        // Los retoques de bici se guardan en W/kg: sin peso no hay conversión.
        toast.error(
          "Para retocar una zona de bici hace falta el peso del atleta (el retoque se guarda en W/kg).",
        );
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
        // En vatios se guarda su W/kg (la moneda del retoque): vatios ÷ peso.
        lowValue: enVatios ? aWkg(low, pesoKg as number) : low,
        highValue: enVatios ? aWkg(high, pesoKg as number) : high,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Zona ${zone.zoneCode} guardada.`);
      setOpen(false);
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
      setOpen(false);
      router.refresh();
    } finally {
      setResetting(false);
    }
  }

  const placeholder = isCycling ? (enVatios ? "250" : "3.80") : "4:05";
  const inputMode = isCycling ? "decimal" : "numeric";
  // En ritmo el primer campo es el extremo RÁPIDO (high); en W/kg, el bajo.
  const primero = isCycling ? lowStr : highStr;
  const segundo = isCycling ? highStr : lowStr;
  const setPrimero = isCycling ? setLowStr : setHighStr;
  const setSegundo = isCycling ? setHighStr : setLowStr;
  const nombreZona = `Zona ${zone.zoneCode} de ${disciplineCode}`;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label={`Editar ${nombreZona}`}
        className={cn(
          "group/celda flex h-11 w-full items-center justify-between gap-2 rounded-[8px] px-2 text-left font-mono tabular-nums md:h-9 pointer-coarse:h-11 text-foreground outline-none transition-colors hover:bg-muted/60 foco",
          open && "bg-muted/60",
        )}
      >
        <span className="truncate">
          {formatZoneRange(zone, disciplineCode)}
          {wkgZone ? (
            <span
              data-testid="zona-wkg-secundario"
              className="ml-2 text-xs text-muted-foreground"
            >
              {formatZoneRange(wkgZone, disciplineCode)}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {isOverride || (zone.source != null && zone.source !== origenColumna) ? (
            <SourceChip source={zone.source} />
          ) : null}
          <Pencil
            className="size-3 text-muted-foreground/50"
            aria-hidden="true"
          />
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3">
        <div className="flex items-center gap-2">
          {isZoneCode(zone.zoneCode) ? (
            <ZoneBadge code={zone.zoneCode} size="sm" />
          ) : null}
          <span className="font-medium">{zone.label}</span>
          <SourceChip source={zone.source} />
        </div>
        <div className="flex items-center gap-1.5">
          <Input
            value={primero}
            onChange={(e) => setPrimero(e.target.value)}
            inputMode={inputMode}
            placeholder={placeholder}
            aria-label={isCycling ? "Mínimo" : "Más rápido"}
            className="h-9 min-w-0 flex-1 font-mono tabular-nums pointer-coarse:h-11"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            value={segundo}
            onChange={(e) => setSegundo(e.target.value)}
            inputMode={inputMode}
            placeholder={placeholder}
            aria-label={isCycling ? "Máximo" : "Más lento"}
            className="h-9 min-w-0 flex-1 font-mono tabular-nums pointer-coarse:h-11"
          />
        </div>
        <div className="flex items-center justify-end gap-1.5">
          {isOverride ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void handleReset()}
              disabled={resetting || saving}
              aria-label={`Restablecer zona ${zone.zoneCode}`}
              className="mr-auto h-9 rounded-full px-3 pointer-coarse:h-11"
            >
              {resetting ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-3.5" aria-hidden="true" />
              )}
              Automático
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setOpen(false)}
            disabled={saving}
            aria-label="Cancelar"
            className="size-9 rounded-full pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            onClick={() => void handleSave()}
            disabled={saving}
            aria-label="Guardar zona"
            className="size-9 rounded-full pointer-coarse:size-11"
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
