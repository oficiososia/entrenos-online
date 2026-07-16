"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { upsertAthleteThreshold } from "@/app/(app)/athletes/actions";
import { formatRelative } from "@/components/athletes/field-origin-badge";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface ThresholdDisciplineInput {
  disciplineId: number;
  code: DisciplineCode;
  /** Umbral actual en segundos (natación seg/100m, carrera seg/km) o null. */
  thresholdPaceSeconds: number | null;
  /** Umbral actual en W/kg (ciclismo) o null. */
  thresholdCyclingDecimal: number | null;
  /** `athlete_thresholds.updated_at` del umbral efectivo, o null si viene del nivel / no existe. */
  updatedAt: string | null;
}

interface AthleteThresholdsCardProps {
  athleteId: string;
  disciplines: ThresholdDisciplineInput[];
}

const PACE_UNIT_LABEL: Record<DisciplineCode, string> = {
  natacion: "min:seg / 100m",
  carrera: "min:seg / km",
  ciclismo: "W/kg",
};

/** Días sin remedir el umbral a partir de los cuales avisamos que está antiguo (8 semanas). */
const STALE_THRESHOLD_DAYS = 56;

/* -------------------------------------------------------------------------- */
/* mm:ss helpers                                                               */
/* -------------------------------------------------------------------------- */

/** segundos → "m:ss" (vacío si null). Ej 90 → "1:30". */
function secondsToMmss(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return "";
  const mm = Math.floor(seconds / 60);
  const ss = Math.round(seconds % 60);
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

/**
 * "m:ss" | "mm:ss" → segundos. Devuelve null si está vacío, NaN si es inválido.
 * Acepta también "ss" suelto (sin minutos) por comodidad.
 */
function mmssToSeconds(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parts = trimmed.split(":");
  if (parts.length === 1) {
    const onlySec = Number(parts[0]);
    if (!Number.isFinite(onlySec) || onlySec < 0) return "invalid";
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
  return Math.round(mm * 60 + ss);
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function AthleteThresholdsCard({
  athleteId,
  disciplines,
}: AthleteThresholdsCardProps) {
  return (
    <div className="flex flex-col divide-y divide-border">
      {disciplines.map((d) => (
        <ThresholdRow key={d.disciplineId} athleteId={athleteId} discipline={d} />
      ))}
    </div>
  );
}

function ThresholdRow({
  athleteId,
  discipline,
}: {
  athleteId: string;
  discipline: ThresholdDisciplineInput;
}) {
  const router = useRouter();
  const isCycling = discipline.code === "ciclismo";

  const initialValue = isCycling
    ? discipline.thresholdCyclingDecimal != null
      ? String(discipline.thresholdCyclingDecimal)
      : ""
    : secondsToMmss(discipline.thresholdPaceSeconds);

  const [value, setValue] = React.useState(initialValue);
  const [saving, setSaving] = React.useState(false);

  // Sincroniza con props si el server revalida con un nuevo valor.
  const [lastInitial, setLastInitial] = React.useState(initialValue);
  if (lastInitial !== initialValue) {
    setLastInitial(initialValue);
    setValue(initialValue);
  }

  const dirty = value.trim() !== initialValue.trim();

  const updatedLabel = discipline.updatedAt
    ? formatRelative(discipline.updatedAt)
    : null;
  const isStale =
    discipline.updatedAt != null &&
    (Date.now() - new Date(discipline.updatedAt).getTime()) / 86_400_000 >
      STALE_THRESHOLD_DAYS;

  async function handleSave() {
    if (saving) return;

    let pace: number | null = null;
    let cycling: number | null = null;

    if (isCycling) {
      const trimmed = value.trim();
      if (trimmed === "") {
        toast.error("Introduce un valor de FTP en W/kg.");
        return;
      }
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n <= 0) {
        toast.error("FTP no válido. Usa un decimal, p.ej. 4.0.");
        return;
      }
      cycling = n;
    } else {
      const parsed = mmssToSeconds(value);
      if (parsed === "invalid") {
        toast.error('Ritmo no válido. Usa el formato "m:ss", p.ej. 4:00.');
        return;
      }
      if (parsed == null) {
        toast.error("Introduce un ritmo umbral.");
        return;
      }
      if (parsed <= 0) {
        toast.error("El ritmo debe ser mayor que cero.");
        return;
      }
      pace = parsed;
    }

    setSaving(true);
    try {
      const res = await upsertAthleteThreshold({
        athleteId,
        disciplineId: discipline.disciplineId,
        thresholdPaceSeconds: pace,
        thresholdCyclingDecimal: cycling,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Umbral guardado.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const inputId = `threshold-${discipline.code}`;

  return (
    <div className="flex flex-wrap items-end gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex w-28 shrink-0 items-center">
        <DisciplineBadge code={discipline.code} size="sm" />
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor={inputId} className="text-[11px] text-muted-foreground">
          {isCycling ? "FTP" : "Ritmo umbral"} · {PACE_UNIT_LABEL[discipline.code]}
        </Label>
        <Input
          id={inputId}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode={isCycling ? "decimal" : "numeric"}
          placeholder={isCycling ? "4.0" : "4:00"}
          className="h-9 max-w-[140px] font-mono tabular-nums"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleSave();
            }
          }}
        />
        {updatedLabel ? (
          <span
            className={
              isStale
                ? "text-[10px] text-amber-600 dark:text-amber-400"
                : "text-[10px] text-muted-foreground"
            }
          >
            Actualizado {updatedLabel}
            {isStale ? " · revisa si sigue vigente" : ""}
          </span>
        ) : null}
      </div>

      <Button
        type="button"
        size="sm"
        variant={dirty ? "default" : "outline"}
        onClick={() => void handleSave()}
        disabled={saving || !dirty}
        className="shrink-0"
      >
        {saving ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : null}
        Guardar
      </Button>
    </div>
  );
}
