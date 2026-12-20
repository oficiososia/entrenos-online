"use client";

/**
 * Los filtros del mapa de bloques: zona, objetivo y «Tiene algo que revisar»
 * (fase 7, 20-dic). Cambian la dirección (`hrefDelFiltro`); el mapa, que es
 * de servidor, filtra con lo que lee de ella. Lo monta `catalog-map.tsx`.
 *
 * Táctil primero (iPad): cada control mide 44 px y nada depende de pasar el
 * ratón por encima.
 */

import { useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import { SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { hrefDelFiltro, type FiltroDelMapa } from "@/lib/library/filtro-del-mapa";

const CHIP =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

export function FiltrosDelMapa({ filtro }: { filtro: FiltroDelMapa }) {
  const router = useRouter();
  const params = useSearchParams();

  function ir(cambio: Partial<FiltroDelMapa>) {
    router.replace(hrefDelFiltro(params?.toString() ?? "", cambio), { scroll: false });
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar bloques">
      <span className="mr-1 text-sm text-muted-foreground">Zona</span>
      {SCAFFOLD_ZONE_CODES.map((z) => {
        const on = filtro.zona === z;
        return (
          <button
            key={z}
            type="button"
            aria-pressed={on}
            onClick={() => ir({ zona: on ? null : z })}
            className={cn(CHIP, on ? "border-foreground bg-muted font-medium" : "bg-background")}
          >
            {z}
          </button>
        );
      })}
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        Objetivo
        <select
          className="h-11 rounded-md border bg-background px-2 text-sm text-foreground"
          value={filtro.objetivo ?? ""}
          onChange={(e) => ir({ objetivo: e.target.value || null })}
        >
          <option value="">Todos</option>
          {SCAFFOLD_OBJECTIVES.map((o) => (
            <option key={o.code} value={o.code}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        aria-pressed={filtro.revisar}
        onClick={() => ir({ revisar: !filtro.revisar })}
        className={cn(CHIP, "ml-auto", filtro.revisar ? "border-foreground bg-muted font-medium" : "bg-background")}
      >
        <span aria-hidden className="size-2 rounded-full bg-amber-600 dark:bg-amber-400" />
        Tiene algo que revisar
      </button>
    </div>
  );
}
