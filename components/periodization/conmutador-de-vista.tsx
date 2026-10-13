"use client";

/**
 * conmutador-de-vista.tsx — «Vista semanas / Hoja completa (Foto)»: las dos
 * caras del mismo plan, y se pasa de una a otra EN LA MISMA SEMANA.
 *
 * Las dos vistas conviven (el dueño quiere «esa tabla gigante» de la Foto):
 * la de semanas es para poner y mover sesiones día a día; la Foto, para los
 * números de todo el plan. Lo que este conmutador añade es no perderse al
 * cambiar: recuerda la SEMANA ACTIVA —la última que el entrenador tocó en una
 * vista, o la más visible de la Foto— y al llegar a la otra la trae a la vista
 * y la resalta un momento.
 *
 * La pestaña vive en la URL (`?tab=`, ver periodization-detail-tabs.tsx); la
 * semana, en `?semana=`. Se cambian con `history.replaceState`, como las
 * pestañas: sin recargar la página (pesada) ni apilar historial.
 */

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarDays, Table2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { PeriodizationFotoView, type PeriodizationFotoViewProps } from "./periodization-foto";
import { useCambiarPestana } from "./periodization-detail-tabs";

/* -------------------------------------------------------------------------- */
/* La semana activa — un almacén mínimo compartido por las dos vistas          */
/* -------------------------------------------------------------------------- */

let semanaActiva: string | null = null;
const oyentes = new Set<() => void>();

/** La vista de semanas o la Foto avisan de la semana que el entrenador está mirando. */
export function marcarSemanaActiva(microcycleId: string | null): void {
  if (semanaActiva === microcycleId) return;
  semanaActiva = microcycleId;
  for (const o of oyentes) o();
}

function suscribir(o: () => void): () => void {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

/** La semana activa (la tocada, o `porDefecto` si no se ha tocado ninguna). */
export function useSemanaActiva(porDefecto: string | null): string | null {
  const v = React.useSyncExternalStore(
    suscribir,
    () => semanaActiva,
    () => null,
  );
  return v ?? porDefecto;
}

/* -------------------------------------------------------------------------- */
/* Llevar una semana a la vista                                                */
/* -------------------------------------------------------------------------- */

/** El elemento que representa una semana en cada vista. */
function elementoDeLaSemana(vista: Vista, microcycleId: string): HTMLElement | null {
  const sel =
    vista === "foto"
      ? `th[data-microcycle-id="${CSS.escape(microcycleId)}"]`
      : `[data-semana-fila="${CSS.escape(microcycleId)}"]`;
  return document.querySelector<HTMLElement>(sel);
}

/**
 * Trae la semana a la vista y la resalta un instante. La vista destino puede
 * tardar un frame en montarse (cambio de pestaña), así que se reintenta unas
 * pocas veces; si no aparece, no pasa nada.
 */
export function llevarALaSemana(vista: Vista, microcycleId: string): void {
  let intentos = 0;
  const intentar = () => {
    const el = elementoDeLaSemana(vista, microcycleId);
    if (!el) {
      if (intentos++ < 30) window.setTimeout(intentar, 80);
      return;
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center", inline: "center" });
    el.setAttribute("data-resaltada", "true");
    window.setTimeout(() => el.removeAttribute("data-resaltada"), 1600);
  };
  intentar();
}

/* -------------------------------------------------------------------------- */
/* El conmutador                                                               */
/* -------------------------------------------------------------------------- */

export type Vista = "semanas" | "foto";

const TAB_DE: Record<Vista, string> = { semanas: "calendario", foto: "foto" };

export function ConmutadorDeVista({
  actual,
  semanaPorDefecto,
  className,
}: {
  actual: Vista;
  /** Semana a la que saltar si el entrenador no ha tocado ninguna (la en curso). */
  semanaPorDefecto: string | null;
  className?: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const semana = useSemanaActiva(semanaPorDefecto);
  const cambiarPestana = useCambiarPestana();

  const semanaEnUrl = searchParams.get("semana");
  const tabEnUrl = searchParams.get("tab");
  // Solo al montar: un enlace directo con `?tab=…&semana=…`.
  const yaLlevada = React.useRef(false);
  React.useEffect(() => {
    if (yaLlevada.current || !semanaEnUrl) return;
    if ((tabEnUrl ?? "resumen") !== TAB_DE[actual]) return;
    yaLlevada.current = true;
    marcarSemanaActiva(semanaEnUrl);
    llevarALaSemana(actual, semanaEnUrl);
  }, [semanaEnUrl, tabEnUrl, actual]);

  function ir(destino: Vista) {
    if (destino === actual) return;
    if (cambiarPestana) {
      cambiarPestana(TAB_DE[destino], { semana });
    } else {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", TAB_DE[destino]);
      if (semana) params.set("semana", semana);
      else params.delete("semana");
      window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
    }
    // La semana se lleva a la vista aquí mismo (y no esperando a la URL, que
    // Next puede reescribir si hay una acción en vuelo).
    if (semana) llevarALaSemana(destino, semana);
  }

  const boton = (v: Vista, etiqueta: string, icono: React.ReactNode) => (
    <button
      type="button"
      aria-pressed={actual === v}
      onClick={() => ir(v)}
      className={cn(
        // Altura real de 44 px en táctil: los dos botones van a 2 px uno del otro y
        // un área invisible ampliada se solaparía con la del vecino.
        "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors pointer-coarse:h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        actual === v
          ? "bg-background text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icono}
      {etiqueta}
    </button>
  );

  return (
    <div
      role="group"
      aria-label="Vista del plan"
      className={cn("inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/50 p-0.5", className)}
    >
      {boton("semanas", "Vista semanas", <CalendarDays className="size-3.5" aria-hidden />)}
      {boton("foto", "Hoja completa (Foto)", <Table2 className="size-3.5" aria-hidden />)}
    </div>
  );
}

/**
 * La Foto, avisando de la semana más visible (su IntersectionObserver ya la
 * calculaba): así «Vista semanas» vuelve a la que el entrenador miraba en la
 * hoja. La página es Server Component y no puede pasar la función; este
 * envoltorio de cliente sí.
 */
export function FotoConSemanaActiva(props: Omit<PeriodizationFotoViewProps, "onActiveMicrocycleChange">) {
  return <PeriodizationFotoView {...props} onActiveMicrocycleChange={marcarSemanaActiva} />;
}
