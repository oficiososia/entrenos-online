/**
 * PIEZAS DE UNA CARRERA EN LA FICHA (rediseño iPhone, 21-dic-2026): el
 * segmentado de color (Va / No va, A / B / C), el bloque de fecha (día y mes
 * en Barlow) y la cuenta atrás. Las usan «Del grupo» y «Las suyas» de la
 * pestaña Carreras (`carreras-del-grupo-del-atleta.tsx`,
 * `athlete-goal-events-card.tsx`).
 *
 * Colores de prioridad: los de siempre (A rojo, B ámbar, C azul), en sólido
 * para el elegido y con texto que pasa AA en claro y en oscuro.
 */
import * as React from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export type TonoDeSegmento = "va" | "no" | "A" | "B" | "C" | "neutro";

const ELEGIDO: Record<TonoDeSegmento, string> = {
  va: "bg-primary text-primary-foreground shadow-sm",
  no: "bg-[var(--tono-error-tinte)] text-[var(--tono-error)] shadow-sm",
  A: "bg-red-700 text-white shadow-sm",
  B: "bg-amber-400 text-amber-950 shadow-sm",
  C: "bg-sky-700 text-white shadow-sm",
  neutro: "bg-card text-foreground shadow-sm",
};

/** La prioridad como etiqueta pequeña (la de la carrera abierta, la de la lista). */
export const CLASE_DE_PRIORIDAD: Record<"A" | "B" | "C", string> = {
  A: "bg-red-500/12 text-red-700 dark:text-red-300",
  B: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  C: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
};

export function Segmentado({
  etiqueta,
  etiquetadoPor,
  children,
  className,
}: {
  etiqueta?: string;
  etiquetadoPor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      aria-labelledby={etiquetadoPor}
      className={cn("inline-flex items-center gap-0.5 rounded-full bg-muted p-0.5", className)}
    >
      {children}
    </div>
  );
}

/**
 * Un segmento. El elegido NO se apaga aunque esté deshabilitado (ya está
 * puesto: tocarlo no hace nada); solo se apagan los que no se pueden elegir.
 */
export function Segmento({
  elegido,
  tono,
  disabled,
  onClick,
  children,
  className,
  title,
}: {
  elegido: boolean;
  tono: TonoDeSegmento;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={elegido}
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={cn(
        "touch-target inline-flex h-7 items-center justify-center gap-1 rounded-full px-3 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 foco pointer-coarse:h-10",
        elegido ? ELEGIDO[tono] : "text-muted-foreground hover:bg-background/70 hover:text-foreground",
        disabled && (elegido ? "cursor-default" : "cursor-not-allowed opacity-45 hover:bg-transparent hover:text-muted-foreground"),
        className,
      )}
    >
      {elegido && tono === "va" ? <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Día y mes en un bloque (Barlow), como en el calendario del teléfono. */
export function BloqueDeFecha({ fecha, apagado = false }: { fecha: string; apagado?: boolean }) {
  const [, m, d] = fecha.split("-").map(Number);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-12 w-11 shrink-0 flex-col items-center justify-center self-start rounded-[12px] leading-none",
        apagado ? "bg-muted text-muted-foreground" : "bg-[var(--tono-info-tinte)] text-[var(--tono-info)]",
      )}
    >
      <span className="font-titulo text-[19px] font-bold tabular-nums">{d}</span>
      <span className="mt-0.5 text-[10px] font-semibold tracking-wide uppercase">{MESES[(m ?? 1) - 1]}</span>
    </span>
  );
}

/** «en 23 días», «mañana», «hoy», «hace 5 días» — fechas ISO de calendario. */
export function textoDeCuentaAtras(fecha: string, hoy: string): string {
  const dias = Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
  if (dias === 0) return "hoy";
  if (dias === 1) return "mañana";
  if (dias === -1) return "ayer";
  if (dias > 0) return dias >= 70 ? `en ${Math.round(dias / 7)} semanas` : `en ${dias} días`;
  return `hace ${-dias} días`;
}

export function CuentaAtras({ fecha, hoy }: { fecha: string; hoy: string }) {
  const pasada = fecha < hoy;
  return (
    <span
      className={cn(
        "shrink-0 text-xs font-medium tabular-nums whitespace-nowrap",
        pasada ? "text-muted-foreground" : "text-[var(--tono-info)]",
      )}
    >
      {textoDeCuentaAtras(fecha, hoy)}
    </span>
  );
}

/** Una etiqueta pequeña de color (lugar, deporte). */
export function Chip({ children, tono = "neutro" }: { children: React.ReactNode; tono?: "neutro" | "marca" }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 max-w-full items-center truncate rounded-full px-2 text-[11px] font-medium",
        tono === "marca" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}
