"use client";

/**
 * day-cell.tsx — un DÍA de la vista de semanas: todas sus sesiones (1, 2 o 3
 * — su semana real tiene lunes y viernes con carrera + fuerza + natación) en
 * el orden en que se hacen (`ordenarSesionesDelDia`, por `scheduled_time`), y
 * un «＋» SIEMPRE visible que abre el panel del hueco (sugerencias de su
 * biblioteca + buscador). Es zona de soltar para arrastrar sesiones.
 *
 * `MarcoDelDia` es la caja del día sin lo que lleva dentro: el número (con su
 * mes el día 1), «hoy», el «＋» y los estados (abierto, fuera del plan, fuera
 * del mes que se ve, soltando encima). La usan
 * este `DayCell` y el día de la semana del GRUPO
 * (`components/grupos/plan-del-grupo/semanas-del-grupo.tsx`), así que los dos
 * días son el mismo por construcción.
 */

import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { dayInitial, formatShortDate, parseDate, todayIso } from "@/lib/periodization/utils";
import { ordenarSesionesDelDia } from "@/lib/periodization/vista-semanas";
import { AssignmentCard } from "./assignment-card";
import { BotonCopiar, textoDeAsignaciones } from "@/components/publish/copiar-para-tp";
import { useTimeline } from "./timeline-context";
import type { AssignmentRow } from "@/lib/periodization/queries";

interface DayCellProps {
  microcycleId: string;
  date: string; // YYYY-MM-DD
  assignments: AssignmentRow[];
  withinPeriodization: boolean;
  /** De un mes de al lado del que se ve (la semana partida del mes): apagado, y se trabaja igual. */
  fueraDelMes?: boolean;
}

export function DayCell({ microcycleId, date, assignments, withinPeriodization, fueraDelMes = false }: DayCellProps) {
  const { openHueco, huecoAbierto } = useTimeline();
  const droppableId = `day:${microcycleId}:${date}`;
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
    data: { microcycleId, date },
    disabled: !withinPeriodization,
  });

  const abierto = huecoAbierto?.microcycleId === microcycleId && huecoAbierto.date === date;
  const ordenadas = React.useMemo(() => ordenarSesionesDelDia(assignments), [assignments]);

  return (
    <MarcoDelDia
      ref={setNodeRef}
      date={date}
      fueraDelPlan={!withinPeriodization}
      fueraDelMes={fueraDelMes}
      encima={isOver}
      abierto={abierto}
      onAnadir={withinPeriodization ? () => openHueco(microcycleId, date) : undefined}
      accion={
        ordenadas.length > 0 ? (
          <BotonCopiar
            soloIcono
            etiqueta="Copiar día"
            texto={() => textoDeAsignaciones(ordenadas, { modo: "lista", delDia: assignments })}
            className={CLASE_COPIAR_DIA}
          />
        ) : null
      }
    >
      {ordenadas.map((a) => (
        <AssignmentCard key={a.id} assignment={a} draggable={withinPeriodization} />
      ))}
    </MarcoDelDia>
  );
}

/**
 * El botón del día, pequeño en la cabecera del día (su área táctil, 44 px en
 * iPad). `pointer-coarse:z-[2]`: esa área sobresale por debajo (sobre la primera
 * sesión, cuyo botón de detalle va a `z-[1]`) y por la derecha (sobre el día
 * siguiente), que van después en el DOM y se quedaban el toque: el botón medía
 * 24×24 para el dedo (QA 14-dic #3).
 */
export const CLASE_COPIAR_DIA = "-my-1 -mr-1 h-6 gap-1 px-1 text-[11px] text-muted-foreground pointer-coarse:z-[2] [&_svg]:size-3";

export function MarcoDelDia({
  ref,
  date,
  fueraDelPlan = false,
  fueraDelMes = false,
  encima = false,
  abierto,
  onAnadir,
  accion,
  children,
}: {
  ref?: React.Ref<HTMLDivElement>;
  date: string; // YYYY-MM-DD
  /** Fuera de las fechas del plan: atenuado y sin «＋». */
  fueraDelPlan?: boolean;
  /** De un mes de al lado del que se ve: fondo apagado, con su «＋» y sus sesiones como siempre. */
  fueraDelMes?: boolean;
  /** Algo se está soltando encima (arrastre). */
  encima?: boolean;
  /** Su panel del hueco está abierto. */
  abierto: boolean;
  /** El «＋»; sin él no se pinta. */
  onAnadir?: () => void;
  /** Lo que va a la derecha del número del día («Copiar día»). */
  accion?: React.ReactNode;
  /** Las sesiones del día, ya en su orden. */
  children: React.ReactNode;
}) {
  const isToday = date === todayIso();
  const d = parseDate(date);
  const initial = dayInitial(d);
  const dayNum = d.getUTCDate();

  return (
    <div
      ref={ref}
      data-day-cell
      className={cn(
        "relative flex min-h-[96px] min-w-0 flex-col gap-1 rounded-lg border border-border bg-transparent p-1.5 transition-colors",
        fueraDelMes && "bg-muted/50",
        fueraDelPlan && "bg-muted/40 opacity-50",
        isToday && "border-foreground/60 bg-card",
        // El drop-target se marca con --primary (4.9:1 sobre la tarjeta en
        // oscuro), no con --accent: como borde se quedaba en 1.2:1.
        encima && "border-foreground bg-muted ring-2 ring-foreground/20",
        abierto && "border-foreground ring-2 ring-foreground/15",
      )}
      data-hoy={isToday || undefined}
      data-fuera-del-mes={fueraDelMes || undefined}
    >
      {/* El nombre del día va en la cabecera de la columna; aquí, el número
          (y la inicial para lectores de pantalla y móvil). Fuera del mes NO se
          atenúa más el número (`/70` daba 4,17:1, axe `color-contrast`): ya lo
          dice el fondo de la celda. */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="sr-only">{initial}</span>
        <span
          className={cn(
            "font-mono tabular-nums",
            isToday && "font-bold text-foreground",
          )}
        >
          {/* El día 1, con su mes: en una semana partida se ve dónde empieza el otro. */}
          {dayNum === 1 ? formatShortDate(date) : dayNum}
          {isToday ? <span className="ml-1 text-[11px] font-semibold">hoy</span> : null}
        </span>
        {accion}
      </div>
      <div className="flex flex-col gap-1">{children}</div>
      {onAnadir ? (
        <button
          type="button"
          onClick={onAnadir}
          aria-label={`Añadir sesión el ${date}`}
          data-ayuda="semana-anadir"
          aria-expanded={abierto}
          className={cn(
            "mt-auto flex items-center justify-center gap-1 rounded-md border border-transparent py-1 pointer-coarse:min-h-11 text-xs text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground foco",
            abierto && "border-border bg-muted text-foreground",
          )}
        >
          <Plus className="size-3" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Añadir</span>
        </button>
      ) : null}
    </div>
  );
}
