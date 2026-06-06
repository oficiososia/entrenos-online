"use client";

/**
 * ProgressionEditor — editor de reglas de progresión semanal por nivel.
 *
 * Componente reutilizable que se integra en el formulario de creación/edición
 * de workout_blocks (ej. /library/new).
 *
 * Uso:
 * ```tsx
 * import { ProgressionEditor } from "@/components/library/progression-editor"
 *
 * <ProgressionEditor
 *   value={progressionRules}
 *   onChange={setProgressionRules}
 * />
 * ```
 *
 * Cuando el toggle está activado muestra:
 * - Nº semanas (default 4)
 * - Semana de descarga (default 4)
 * - % de descarga (default 60%)
 * - Dimensión: reps | duración | distancia
 * - Tabla nivel × (base + incremento)
 * - Vista previa: qué valor sale en cada (nivel, semana)
 */

import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProgressionRules, LevelRule } from "@/lib/library/block-resolver";

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

export interface ProgressionEditorProps {
  value: ProgressionRules | null;
  onChange: (rules: ProgressionRules | null) => void;
}

/* -------------------------------------------------------------------------- */
/* Valores por defecto                                                         */
/* -------------------------------------------------------------------------- */

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const DIMENSION_LABELS: Record<ProgressionRules["dimension"], string> = {
  reps: "Repeticiones (nº series)",
  duration_s: "Duración (segundos por esfuerzo)",
  distance_m: "Distancia (metros por esfuerzo)",
};

/** Valores base y incremento predeterminados por nivel (escala lineal). */
function defaultByLevel(
  dimension: ProgressionRules["dimension"],
): Record<string, LevelRule> {
  const result: Record<string, LevelRule> = {};
  for (const n of LEVELS) {
    // Base escala con el nivel: N1 base mínimo, N10 base máximo
    const factor = (n - 1) / 9; // 0..1

    let base: number;
    let increment: number;

    if (dimension === "reps") {
      base = Math.round(4 + factor * 12); // N1=4, N10=16
      increment = 1 + Math.round(factor); // N1=1, N10=2
    } else if (dimension === "duration_s") {
      base = Math.round(60 + factor * 180); // N1=60s, N10=240s
      increment = 15 + Math.round(factor * 15); // N1=15s, N10=30s
    } else {
      // distance_m
      base = Math.round((200 + factor * 1400) / 25) * 25; // N1=200m, N10=1600m
      increment = Math.round((50 + factor * 150) / 25) * 25; // N1=50m, N10=200m
    }

    result[`N${n}`] = { base, increment };
  }
  return result;
}

const DEFAULT_RULES: ProgressionRules = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps",
  by_level: defaultByLevel("reps"),
};

/* -------------------------------------------------------------------------- */
/* Helpers de cálculo para la vista previa                                     */
/* -------------------------------------------------------------------------- */

function computeValue(
  levelRule: LevelRule,
  week: number,
  rules: ProgressionRules,
): number {
  if (week === rules.deload_week) {
    return Math.max(1, Math.round(levelRule.base * rules.deload_pct));
  }
  return levelRule.base + (week - 1) * levelRule.increment;
}

function formatValue(value: number, dimension: ProgressionRules["dimension"]): string {
  if (dimension === "reps") return `${value} rep`;
  if (dimension === "duration_s") {
    if (value >= 60) {
      const m = Math.floor(value / 60);
      const s = value % 60;
      return s > 0 ? `${m}m${s}s` : `${m}min`;
    }
    return `${value}s`;
  }
  return `${value}m`;
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                   */
/* -------------------------------------------------------------------------- */

export function ProgressionEditor({ value, onChange }: ProgressionEditorProps) {
  const enabled = value !== null;
  const rules = value ?? DEFAULT_RULES;

  /* ---- activar/desactivar ---- */
  function handleToggle(checked: boolean) {
    onChange(checked ? { ...DEFAULT_RULES } : null);
  }

  /* ---- actualizar campo escalar ---- */
  function setField<K extends keyof ProgressionRules>(
    key: K,
    val: ProgressionRules[K],
  ) {
    onChange({ ...rules, [key]: val });
  }

  /* ---- actualizar regla de un nivel ---- */
  function setLevelRule(n: number, field: keyof LevelRule, raw: string) {
    const num = parseInt(raw, 10);
    if (isNaN(num) || num < 0) return;
    const key = `N${n}`;
    const prev = rules.by_level[key] ?? { base: 0, increment: 1 };
    onChange({
      ...rules,
      by_level: {
        ...rules.by_level,
        [key]: { ...prev, [field]: num },
      },
    });
  }

  /* ---- cambiar dimensión (regenera by_level con defaults nuevos) ---- */
  function handleDimensionChange(dim: ProgressionRules["dimension"]) {
    onChange({
      ...rules,
      dimension: dim,
      by_level: defaultByLevel(dim),
    });
  }

  const weeks = Array.from({ length: rules.weeks }, (_, i) => i + 1);

  return (
    <div className="space-y-4">
      {/* Toggle principal */}
      <div className="flex items-center gap-3">
        <Switch
          id="progression-toggle"
          checked={enabled}
          onCheckedChange={handleToggle}
        />
        <Label htmlFor="progression-toggle" className="cursor-pointer">
          Aplicar progresión semanal
        </Label>
      </div>

      {!enabled && (
        <p className="text-sm text-muted-foreground">
          Todos los atletas recibirán el mismo bloque sin ajuste por nivel o semana.
        </p>
      )}

      {enabled && (
        <div className="space-y-5 rounded-lg border bg-muted/30 p-4">
          {/* Fila: semanas + semana descarga + % descarga */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-xs font-medium">Semanas del meso</Label>
              <Input
                type="number"
                min={2}
                max={8}
                value={rules.weeks}
                onChange={(e) => {
                  const w = parseInt(e.target.value, 10);
                  if (!isNaN(w) && w >= 2 && w <= 8) setField("weeks", w);
                }}
                className="h-8 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium">Semana descarga</Label>
              <Input
                type="number"
                min={1}
                max={rules.weeks}
                value={rules.deload_week}
                onChange={(e) => {
                  const w = parseInt(e.target.value, 10);
                  if (!isNaN(w) && w >= 1 && w <= rules.weeks)
                    setField("deload_week", w);
                }}
                className="h-8 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium">% descarga</Label>
              <Input
                type="number"
                min={20}
                max={90}
                step={5}
                value={Math.round(rules.deload_pct * 100)}
                onChange={(e) => {
                  const pct = parseInt(e.target.value, 10);
                  if (!isNaN(pct) && pct >= 10 && pct <= 100)
                    setField("deload_pct", pct / 100);
                }}
                className="h-8 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium">Dimensión</Label>
              <Select
                value={rules.dimension}
                onValueChange={(v) =>
                  handleDimensionChange(v as ProgressionRules["dimension"])
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(
                    Object.entries(DIMENSION_LABELS) as [
                      ProgressionRules["dimension"],
                      string,
                    ][]
                  ).map(([val, label]) => (
                    <SelectItem key={val} value={val} className="text-xs">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Tabla: nivel × base + incremento */}
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Configuración por nivel
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-1.5 pr-3 text-left font-medium">Nivel</th>
                    <th className="py-1.5 px-2 text-left font-medium">
                      Base (sem 1)
                    </th>
                    <th className="py-1.5 px-2 text-left font-medium">
                      +/semana
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {LEVELS.map((n) => {
                    const key = `N${n}`;
                    const lr = rules.by_level[key] ?? { base: 0, increment: 1 };
                    return (
                      <tr key={n} className="border-b last:border-0">
                        <td className="py-1.5 pr-3 font-mono text-xs font-semibold">
                          N{n}
                        </td>
                        <td className="py-1 px-2">
                          <Input
                            type="number"
                            min={0}
                            value={lr.base}
                            onChange={(e) =>
                              setLevelRule(n, "base", e.target.value)
                            }
                            className="h-7 w-24 text-xs"
                          />
                        </td>
                        <td className="py-1 px-2">
                          <Input
                            type="number"
                            min={0}
                            value={lr.increment}
                            onChange={(e) =>
                              setLevelRule(n, "increment", e.target.value)
                            }
                            className="h-7 w-20 text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vista previa: nivel × semana */}
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Vista previa — valores efectivos
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-1 pr-2 text-left">Nivel</th>
                    {weeks.map((w) => (
                      <th
                        key={w}
                        className={`py-1 px-2 text-center font-medium ${
                          w === rules.deload_week
                            ? "text-amber-600 dark:text-amber-400"
                            : ""
                        }`}
                      >
                        S{w}
                        {w === rules.deload_week ? " ↓" : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LEVELS.map((n) => {
                    const key = `N${n}`;
                    const lr = rules.by_level[key];
                    if (!lr) return null;
                    return (
                      <tr key={n} className="border-b last:border-0">
                        <td className="py-1 pr-2 font-mono font-semibold">
                          N{n}
                        </td>
                        {weeks.map((w) => {
                          const val = computeValue(lr, w, rules);
                          const isDeload = w === rules.deload_week;
                          return (
                            <td
                              key={w}
                              className={`py-1 px-2 text-center tabular-nums ${
                                isDeload
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-foreground"
                              }`}
                            >
                              {formatValue(val, rules.dimension)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Las semanas marcadas con{" "}
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                S{rules.deload_week} ↓
              </span>{" "}
              son de descarga ({Math.round(rules.deload_pct * 100)}% del base).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
