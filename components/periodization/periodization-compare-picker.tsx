"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ComparePickerItem {
  id: string;
  name: string;
  athleteName: string;
}

/**
 * Picker de periodizaciones para `/periodization/comparar` (Fase 7). Cliente
 * simple: checkboxes + botón «Comparar» que navega a `?ids=a,b,c` (la fuente
 * de verdad de la seleccion sigue siendo la URL, no estado global: así la
 * vista es enlazable/compartible tal como pide `diseno.md` §4.4).
 */
export function PeriodizationComparePicker({
  periodizations,
  selectedIds,
}: {
  periodizations: ComparePickerItem[];
  selectedIds: string[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [checked, setChecked] = React.useState<Set<string>>(new Set(selectedIds));

  const toggle = (id: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCompare = () => {
    // Conserva el resto de parámetros (p. ej. `testAthletes=1`): reescribir la
    // URL entera apagaría el interruptor de atletas de prueba al comparar.
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("ids", [...checked].join(","));
    router.push(`/periodization/comparar?${params.toString()}`);
  };

  if (periodizations.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay periodizaciones todavía.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-4">
      <div className="flex flex-wrap gap-2">
        {periodizations.map((p) => {
          const isChecked = checked.has(p.id);
          return (
            <label
              key={p.id}
              className={cn(
                "touch-target flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs transition-colors",
                isChecked
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border text-muted-foreground hover:border-foreground/30",
              )}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggle(p.id)}
                className="size-3.5 accent-primary"
              />
              <span className="font-medium text-foreground">{p.athleteName}</span>
              <span className="text-muted-foreground">· {p.name}</span>
            </label>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          onClick={handleCompare}
          disabled={checked.size < 2}
        >
          Comparar ({checked.size})
        </Button>
        {checked.size === 1 ? (
          <span className="text-xs text-muted-foreground">
            Selecciona al menos 2 para comparar.
          </span>
        ) : null}
      </div>
    </div>
  );
}
