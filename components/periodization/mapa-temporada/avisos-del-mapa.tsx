"use client";

/**
 * avisos-del-mapa.tsx — Los AVISOS del mapa de temporada (los de
 * `avisos.ts` del motor: reglas, sin IA), todos a la vista y ordenados por
 * gravedad. Tocar uno que habla de un bloque abre ese bloque.
 */

import { AlertTriangle, Info, OctagonAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { AvisoMapa } from "@/lib/periodization/mapa-temporada/tipos";

const ORDEN: Record<AvisoMapa["gravedad"], number> = { critico: 0, aviso: 1, info: 2 };

export function AvisosDelMapa({
  avisos,
  onBloque,
  metodologia,
  avisosDeLectura,
}: {
  avisos: AvisoMapa[];
  onBloque: (i: number) => void;
  metodologia: string | null;
  avisosDeLectura: string[];
}) {
  const ordenados = [...avisos].sort((a, b) => ORDEN[a.gravedad] - ORDEN[b.gravedad] || a.desde.localeCompare(b.desde));
  const n = (g: AvisoMapa["gravedad"]) => avisos.filter((a) => a.gravedad === g).length;
  return (
    <section aria-label="Avisos" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">Avisos</h2>
        <span className="text-xs text-muted-foreground">
          {avisos.length === 0
            ? "ninguno"
            : `${n("critico")} importantes · ${n("aviso")} a revisar · ${n("info")} informativos`}
          {" · "}calculados con reglas, sin IA{metodologia ? ` · zonas de ${metodologia}` : ""}
        </span>
      </div>
      {avisosDeLectura.map((t) => (
        <p key={t} role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
          {t}
        </p>
      ))}
      {ordenados.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {ordenados.map((a, k) => {
            const Icono = a.gravedad === "critico" ? OctagonAlert : a.gravedad === "aviso" ? AlertTriangle : Info;
            const cuerpo = (
              <>
                <Icono className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  {a.texto}
                  <span className="ml-1 text-xs opacity-75">
                    ({formatShortDate(a.desde)}
                    {a.hasta !== a.desde ? ` – ${formatShortDate(a.hasta)}` : ""})
                  </span>
                </span>
              </>
            );
            const clase = cn(
              "flex w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm",
              a.gravedad === "critico" && "bg-destructive/10 text-destructive",
              a.gravedad === "aviso" && "bg-amber-500/10 text-amber-900 dark:text-amber-100",
              a.gravedad === "info" && "bg-muted/60 text-foreground",
            );
            return (
              <li key={`${a.codigo}-${a.desde}-${k}`}>
                {a.bloque != null ? (
                  <button type="button" className={cn(clase, "touch-target min-h-11")} onClick={() => onBloque(a.bloque!)}>
                    {cuerpo}
                  </button>
                ) : (
                  <div className={clase}>{cuerpo}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
