"use client";

import * as React from "react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LevelBadge } from "@/components/domain/level-badge";
import { updateAthleteLevel } from "@/app/(app)/athletes/actions";

interface AthleteLevelSelectProps {
  athleteId: string;
  disciplineId: number;
  /** Nombre humano de la disciplina, para el aviso y el nombre accesible. */
  disciplineName: string;
  /** Nivel actual (1..10) o `undefined` si no lo tiene declarado. */
  initialN: number | undefined;
}

const LEVEL_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);
const CLEAR_VALUE = "__clear__";

/**
 * El nivel de UNA disciplina, editable en su celda de la tabla «Por
 * disciplina» de la ficha. Se guarda al elegir (no espera al «Guardar
 * cambios» de la ficha): es su propia fila en `athlete_discipline_levels`, y
 * si falla vuelve al valor anterior.
 */
export function AthleteLevelSelect({
  athleteId,
  disciplineId,
  disciplineName,
  initialN,
}: AthleteLevelSelectProps) {
  const [value, setValue] = React.useState<string>(
    initialN != null ? String(initialN) : CLEAR_VALUE,
  );
  const [isPending, startTransition] = React.useTransition();

  function handleChange(raw: string | null) {
    const next = raw ?? CLEAR_VALUE;
    const prev = value;
    setValue(next);

    const levelN =
      next === CLEAR_VALUE || next === "" ? null : Number.parseInt(next, 10);

    startTransition(async () => {
      const result = await updateAthleteLevel(
        athleteId,
        disciplineId,
        levelN ?? null,
      );
      if (!result.ok) {
        setValue(prev);
        toast.error(result.error);
        return;
      }
      toast.success(
        levelN == null
          ? `Nivel limpiado en ${disciplineName}`
          : `Nivel N${levelN} guardado en ${disciplineName}`,
      );
    });
  }

  return (
    <Select value={value} onValueChange={handleChange} disabled={isPending}>
      <SelectTrigger
        size="sm"
        className="min-w-[104px]"
        aria-label={`Nivel en ${disciplineName}`}
      >
        {/* Mismo gotcha ya arreglado en new-periodization-dialog.tsx y
            duplicate-week-dialog.tsx (bugfixes/next16-baseui): sin children
            explícitos, <SelectValue> cae a mostrar el `value` crudo
            ("__clear__") en el estado CERRADO en vez del placeholder,
            aunque el popup abierto pinte bien las opciones. */}
        <SelectValue placeholder="Sin nivel">
          {value === CLEAR_VALUE ? (
            <span className="text-muted-foreground">Sin nivel</span>
          ) : (
            <LevelBadge n={Number(value)} size="sm" />
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={CLEAR_VALUE}>
          <span className="text-muted-foreground">Sin nivel</span>
        </SelectItem>
        {LEVEL_OPTIONS.map((n) => (
          <SelectItem key={n} value={String(n)}>
            <LevelBadge n={n} size="sm" />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
