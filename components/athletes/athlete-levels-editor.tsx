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
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { updateAthleteLevel } from "@/app/(app)/athletes/actions";

interface DisciplineLite {
  id: number;
  code: string;
  name: string;
}

interface AthleteLevelsEditorProps {
  athleteId: string;
  disciplines: DisciplineLite[];
  /** Mapping discipline_code → current level n (1..10) or undefined. */
  initialLevels: Record<string, number>;
}

const LEVEL_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);
const CLEAR_VALUE = "__clear__";

function isDisciplineCode(c: string): c is DisciplineCode {
  return c === "natacion" || c === "ciclismo" || c === "carrera";
}

export function AthleteLevelsEditor({
  athleteId,
  disciplines,
  initialLevels,
}: AthleteLevelsEditorProps) {
  return (
    <div className="flex flex-col divide-y divide-border">
      {disciplines.map((d) => (
        <LevelRow
          key={d.id}
          athleteId={athleteId}
          discipline={d}
          initialN={initialLevels[d.code]}
        />
      ))}
    </div>
  );
}

interface LevelRowProps {
  athleteId: string;
  discipline: DisciplineLite;
  initialN: number | undefined;
}

function LevelRow({ athleteId, discipline, initialN }: LevelRowProps) {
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
        discipline.id,
        levelN ?? null,
      );
      if (!result.ok) {
        setValue(prev);
        toast.error(result.error);
        return;
      }
      toast.success(
        levelN == null
          ? `Nivel limpiado en ${discipline.name}`
          : `Nivel N${levelN} guardado en ${discipline.name}`,
      );
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="flex min-w-0 items-center gap-2">
        {isDisciplineCode(discipline.code) ? (
          <DisciplineBadge code={discipline.code} size="sm" />
        ) : (
          <span className="text-sm text-foreground">{discipline.name}</span>
        )}
      </div>
      <Select
        value={value}
        onValueChange={handleChange}
        disabled={isPending}
      >
        <SelectTrigger className="min-w-[120px]">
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
    </div>
  );
}
