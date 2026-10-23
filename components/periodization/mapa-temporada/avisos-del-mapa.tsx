"use client";

/**
 * avisos-del-mapa.tsx — Los AVISOS del mapa de temporada (los de
 * `avisos.ts` del motor) bajo la tabla: una lista corta de frases con su
 * fecha, por gravedad. Tocar uno que habla de un bloque abre ese bloque.
 */

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { AvisoMapa } from "@/lib/periodization/mapa-temporada/tipos";

const ORDEN: Record<AvisoMapa["gravedad"], number> = { critico: 0, aviso: 1, info: 2 };

/**
 * Los que NO se listan: explican la pantalla en vez de dar un dato (la casilla
 * vacía ya se ve vacía, la carrera fuera del plan ya se ve sobre sus semanas rayadas).
 */
const NO_SE_LISTAN: ReadonlySet<AvisoMapa["codigo"]> = new Set([
  "carga_aproximada_sin_definir",
  "carrera_fuera_del_mapa",
  "carga_estimada_sin_metodologia",
]);

export function avisosALaVista(avisos: readonly AvisoMapa[]): AvisoMapa[] {
  return avisos.filter((a) => !NO_SE_LISTAN.has(a.codigo));
}

export function AvisosDelMapa({
  avisos,
  onBloque,
  avisosDeLectura,
}: {
  avisos: AvisoMapa[];
  onBloque: (i: number) => void;
  avisosDeLectura: string[];
}) {
  const ordenados = avisosALaVista(avisos).sort((a, b) => ORDEN[a.gravedad] - ORDEN[b.gravedad] || a.desde.localeCompare(b.desde));
  if (ordenados.length === 0 && avisosDeLectura.length === 0) return null;
  return (
    <ul aria-label="Avisos" className="flex flex-col gap-1 text-sm">
      {avisosDeLectura.map((t) => (
        <li key={t} role="alert" className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1">
          {t}
        </li>
      ))}
      {ordenados.map((a, k) => {
        const fecha = `${formatShortDate(a.desde)}${a.hasta !== a.desde ? ` – ${formatShortDate(a.hasta)}` : ""}`;
        const clase = cn(
          "flex w-full items-baseline gap-2 rounded px-2 py-1 text-left",
          a.gravedad === "critico" && "bg-destructive/10 text-destructive",
          a.gravedad === "aviso" && "bg-amber-500/10 text-amber-900 dark:text-amber-100",
          a.gravedad === "info" && "bg-muted/60 text-foreground",
        );
        const cuerpo = (
          <>
            <span className="shrink-0 font-mono text-xs tabular-nums opacity-75">{fecha}</span>
            <span className="min-w-0">{a.texto}</span>
          </>
        );
        return (
          <li key={`${a.codigo}-${a.desde}-${k}`}>
            {a.bloque != null ? (
              <button type="button" className={cn(clase, "touch-target min-h-8 pointer-coarse:min-h-11")} onClick={() => onBloque(a.bloque!)}>
                {cuerpo}
              </button>
            ) : (
              <div className={clase}>{cuerpo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
