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
import {
  textoDeSugerencia,
  type SugerenciaParaFicha,
} from "@/lib/athletes/sugerir-nivel";

interface AthleteLevelSelectProps {
  athleteId: string;
  disciplineId: number;
  /** Nombre humano de la disciplina, para el aviso y el nombre accesible. */
  disciplineName: string;
  /** Nivel actual (1..10) o `undefined` si no lo tiene declarado. */
  initialN: number | undefined;
  /**
   * Nivel que sugiere la tabla de umbrales (ya sin el caso «coincide»). Nunca
   * se aplica solo: el botón lo guarda por el mismo camino que el selector.
   */
  sugerencia?: SugerenciaParaFicha;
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
  sugerencia = null,
}: AthleteLevelSelectProps) {
  const [value, setValue] = React.useState<string>(
    initialN != null ? String(initialN) : CLEAR_VALUE,
  );
  const [isPending, startTransition] = React.useTransition();

  function guardar(next: string) {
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

  function handleChange(raw: string | null) {
    guardar(raw ?? CLEAR_VALUE);
  }

  // La sugerencia desaparece en cuanto el nivel pasa a ser el sugerido.
  const sugerido =
    sugerencia != null && "n" in sugerencia && Number(value) !== sugerencia.n
      ? sugerencia
      : null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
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
    {sugerido ? (
      <>
        <button
          type="button"
          disabled={isPending}
          onClick={() => guardar(String(sugerido.n))}
          aria-label={`Usar ${textoDeSugerencia(sugerido)} en ${disciplineName}`}
          className="inline-flex h-8 items-center rounded-md border border-primary/40 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-3"
        >
          Usar N{sugerido.n}
        </button>
        {sugerido.entre ? (
          <span className="text-[11px] text-muted-foreground">
            entre N{sugerido.entre[0]} y N{sugerido.entre[1]}
          </span>
        ) : null}
      </>
    ) : sugerencia != null && "sinPeso" in sugerencia ? (
      <span className="text-[11px] text-muted-foreground">Sin peso</span>
    ) : null}
    </div>
  );
}
