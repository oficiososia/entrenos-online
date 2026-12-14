"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import {
  hrefDePicos,
  NOMBRE_DE_PICOS,
  PRESETS_PICOS,
  type PeriodosDePicos,
  type PresetPicos,
} from "@/lib/carga/periodo-picos";

/**
 * Los periodos de las curvas de picos (potencia de bici y ritmo de carrera):
 * el principal (por defecto «Histórico», el mejor histórico) y, aparte, con
 * qué compararlo (por defecto «No»). Cada botón es un enlace a la misma página
 * con `?picos=…&picosvs=…` (`lib/carga/periodo-picos.ts`) que conserva el
 * resto de la URL; con `alElegir`, el clic NO navega: avisa y quien lo pinta
 * (`picos-de-la-carga.tsx`) cambia las curvas al momento, sin volver al
 * servidor. Enlaces `<a>` y no `<Link>`: un `<Link>` prefetchea la página
 * entera de análisis por cada botón (quince peticiones al abrirla).
 *
 * Táctil: `touch-target` lleva cada diana a 44 px con el dedo. Lo pinta
 * `components/carga/picos-de-la-carga.tsx`, encima de las dos curvas.
 */

const SEGMENTO =
  "touch-target inline-flex h-8 items-center justify-center pointer-coarse:h-11 pointer-coarse:min-w-11 px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-colors foco focus-visible:ring-inset ";

function Grupo({
  etiqueta,
  opciones,
  activo,
  href,
  alPulsar,
}: {
  etiqueta: string;
  opciones: ReadonlyArray<{ clave: PresetPicos | null; texto: string; titulo: string }>;
  activo: PresetPicos | null;
  href: (clave: PresetPicos | null) => string;
  alPulsar?: (clave: PresetPicos | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{etiqueta}</span>
      <nav aria-label={`${etiqueta} (picos)`} className="inline-flex flex-wrap overflow-hidden rounded-lg border border-border">
        {opciones.map((o, i) => {
          const esActivo = o.clave === activo;
          return (
            <a
              key={o.clave ?? "no"}
              href={href(o.clave)}
              onClick={(e) => {
                // Abrir en otra pestaña (Ctrl/Cmd/rueda) sigue siendo un enlace.
                if (!alPulsar || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                alPulsar(o.clave);
              }}
              title={o.titulo}
              aria-current={esActivo ? "page" : undefined}
              className={cn(
                SEGMENTO,
                i > 0 && "border-l border-border",
                esActivo ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {o.texto}
            </a>
          );
        })}
      </nav>
    </div>
  );
}

export function SelectorPeriodoPicos({
  base,
  sp,
  periodos,
  alElegir,
}: {
  /** La ruta de la página (`/athletes/<id>/carga`). */
  base: string;
  /** Los parámetros de la URL, que los enlaces conservan. */
  sp: Record<string, string | string[] | undefined>;
  periodos: PeriodosDePicos;
  /** Si se da, el clic no navega: se elige aquí (principal y comparado). */
  alElegir?: (principal: PresetPicos, comparado: PresetPicos | null) => void;
}) {
  const principal = periodos.principal.preset;
  const comparado = periodos.comparado?.preset ?? null;
  const opciones = PRESETS_PICOS.map((p) => ({ clave: p, texto: NOMBRE_DE_PICOS[p].corto, titulo: NOMBRE_DE_PICOS[p].largo }));
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Grupo
        etiqueta="Periodo"
        opciones={opciones}
        activo={principal}
        href={(p) => hrefDePicos(base, sp, p ?? "todo", comparado === p ? null : comparado)}
        alPulsar={alElegir ? (p) => alElegir(p ?? "todo", comparado === p ? null : comparado) : undefined}
      />
      <Grupo
        etiqueta="Comparar con"
        opciones={[{ clave: null, texto: "No", titulo: "Sin comparar" }, ...opciones.filter((o) => o.clave !== principal)]}
        activo={comparado}
        href={(p) => hrefDePicos(base, sp, principal, p)}
        alPulsar={alElegir ? (p) => alElegir(principal, p) : undefined}
      />
    </div>
  );
}
