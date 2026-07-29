import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { formatShortDate } from "@/lib/periodization/utils";
import {
  formatPlanWindow,
  type PlanListGroup,
  type PlanListRow,
  type PlanStatus,
} from "@/lib/periodization/plan-list-rows";

/**
 * Lista de periodizaciones como TABLA densa — "el vistazo del lunes por la
 * mañana": una fila por plan, un renglón por atleta, y las ocho señales que el
 * entrenador necesita antes de abrir nada.
 *
 * Sustituye a la rejilla de tarjetas 3-por-fila
 * (`periodization-list-card.tsx`, que sigue viva en la ficha del atleta):
 * con 20 atletas aquella obligaba a hacer scroll por ~7 datos sueltos por
 * tarjeta. La agrupación por atleta se mantiene, pero como FILA de grupo
 * dentro de una sola tabla — así hay una única cabecera, y esa cabecera puede
 * quedarse fija.
 *
 * Server component: solo pinta datos ya resueltos (`buildPlanListGroups`), no
 * necesita estado ni handlers.
 */

const COLUMN_COUNT = 8;

/* -------------------------------------------------------------------------- */
/* Celdas                                                                      */
/* -------------------------------------------------------------------------- */

const STATUS_LABEL: Record<PlanStatus, string> = {
  upcoming: "Por empezar",
  active: "En curso",
  finished: "Finalizada",
};

/** Guion largo em-dash reutilizado como "no hay dato" en toda la tabla. */
function Empty() {
  return (
    <span className="text-muted-foreground/60" aria-label="Sin dato">
      —
    </span>
  );
}

function StatusCell({ row }: { row: PlanListRow }) {
  if (row.status !== "active") {
    return (
      <span
        className={
          row.status === "upcoming"
            ? "text-foreground"
            : "text-muted-foreground"
        }
      >
        {STATUS_LABEL[row.status]}
      </span>
    );
  }

  return (
    <span className="flex items-center gap-2">
      {/* Barra fina + número: el % solo no dice si va lento o rápido, y la
          barra sola no es legible a este tamaño. Van juntos. */}
      <span
        className="relative h-1 w-10 shrink-0 overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-foreground/70"
          style={{ width: `${row.progressPct}%` }}
        />
      </span>
      <span className="font-mono tabular-nums text-foreground">
        {row.progressPct}%
      </span>
      <span className="sr-only">{STATUS_LABEL.active}</span>
    </span>
  );
}

function PhaseCell({ phase }: { phase: PlanListRow["phase"] }) {
  if (!phase) return <Empty />;
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: phase.colorHex }}
        aria-hidden="true"
      />
      <span className="truncate text-foreground">{phase.name}</span>
    </span>
  );
}

function WeeksCell({ row }: { row: PlanListRow }) {
  return (
    <span className="flex items-baseline justify-end gap-1.5 whitespace-nowrap">
      <span className="font-mono tabular-nums text-foreground">
        {row.totalWeeks}
      </span>
      {row.weeksToEvent !== null ? (
        /* "al A" va escrito, no implícito: en un plan que aún no ha empezado
           las semanas restantes pueden ser MÁS que las del plan (la carrera
           cae más allá del final), y sin la etiqueta los dos números juntos
           se leen como una errata. */
        <span
          className="text-muted-foreground"
          title={`Quedan ${row.weeksToEvent} semanas para ${row.aEvent?.name ?? "el evento A"}`}
        >
          <span className="font-mono tabular-nums">·{row.weeksToEvent}</span> al
          A
        </span>
      ) : null}
    </span>
  );
}

function WindowCell({ row }: { row: PlanListRow }) {
  const { start, end } = formatPlanWindow(row.startDate, row.endDate);
  return (
    <>
      {start}
      <span aria-hidden="true"> → </span>
      <span className="sr-only">a </span>
      {end}
    </>
  );
}

function EventCell({ aEvent }: { aEvent: PlanListRow["aEvent"] }) {
  if (!aEvent) return <Empty />;
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="truncate text-foreground" title={aEvent.name}>
        {aEvent.name}
      </span>
      <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
        {formatShortDate(aEvent.date)}
      </span>
    </span>
  );
}

function HoursCell({ hours }: { hours: number | null }) {
  if (hours === null) return <Empty />;
  return (
    <span className="font-mono tabular-nums text-foreground">
      {hours.toLocaleString("es-ES", { maximumFractionDigits: 1 })}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabla                                                                       */
/* -------------------------------------------------------------------------- */

const HEAD_CLS =
  "h-8 px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground";

interface PeriodizationListTableProps {
  groups: PlanListGroup[];
}

export function PeriodizationListTable({ groups }: PeriodizationListTableProps) {
  return (
    /*
     * Cabecera fija: `components/ui/table.tsx` envuelve la tabla en un div con
     * `overflow-x-auto`. Por CSS, si un eje del overflow deja de ser `visible`
     * el otro computa a `auto` — o sea que ESE div ya es el contenedor de
     * scroll, y un `<thead>` sticky dentro se ancla a él, no a la ventana. Por
     * eso le acotamos la altura desde fuera: con pocos planes no llega al tope
     * y el sticky es un no-op; cuando la lista crece, el contenedor scrollea y
     * la cabecera se queda fija — que es justo lo que se pide.
     */
    <div className="overflow-hidden rounded-lg border border-border [&>[data-slot=table-container]]:max-h-[calc(100svh-var(--header-height)-11rem)]">
      <Table className="text-xs">
        <TableHeader className="sticky top-0 z-10 bg-background">
          <TableRow className="hover:bg-transparent">
            <TableHead className={HEAD_CLS}>Plan</TableHead>
            <TableHead className={HEAD_CLS}>Fase actual</TableHead>
            <TableHead className={`${HEAD_CLS} hidden md:table-cell`}>
              Ventana
            </TableHead>
            <TableHead className={`${HEAD_CLS} text-right`}>
              <abbr
                title="Semanas totales del plan · semanas restantes al evento A"
                className="no-underline"
              >
                Sem.
              </abbr>
            </TableHead>
            <TableHead className={HEAD_CLS}>Evento A</TableHead>
            <TableHead className={HEAD_CLS}>Estado</TableHead>
            <TableHead className={`${HEAD_CLS} hidden md:table-cell text-right`}>
              <abbr title="Horas por semana objetivo" className="no-underline">
                h/sem
              </abbr>
            </TableHead>
            <TableHead className={`${HEAD_CLS} w-8`}>
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {groups.map((group) => (
            <React.Fragment key={group.athlete.id}>
              {/* Renglón de atleta. `<th scope="colgroup">` (no un td) porque
                  es literalmente el rótulo del grupo de filas que sigue. */}
              <TableRow className="hover:bg-transparent">
                <TableHead
                  scope="colgroup"
                  colSpan={COLUMN_COUNT}
                  className="h-auto border-t border-border bg-muted/40 px-2 py-1.5 first:border-t-0"
                >
                  <span className="flex items-center gap-2">
                    <AthleteAvatar
                      firstName={group.athlete.first_name}
                      lastName={group.athlete.last_name}
                      size="sm"
                    />
                    <Link
                      href={`/athletes/${group.athlete.id}`}
                      className="text-xs font-semibold text-foreground hover:underline"
                    >
                      {group.athlete.first_name} {group.athlete.last_name}
                    </Link>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      · {group.rows.length} plan
                      {group.rows.length === 1 ? "" : "es"}
                    </span>
                  </span>
                </TableHead>
              </TableRow>

              {group.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-[22ch] px-2 py-1.5">
                    <Link
                      href={`/periodization/${row.id}`}
                      className="block truncate font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      title={row.name}
                    >
                      {row.name}
                    </Link>
                  </TableCell>

                  <TableCell className="max-w-[16ch] px-2 py-1.5">
                    <PhaseCell phase={row.phase} />
                  </TableCell>

                  <TableCell className="hidden px-2 py-1.5 font-mono tabular-nums whitespace-nowrap text-muted-foreground md:table-cell">
                    <WindowCell row={row} />
                  </TableCell>

                  <TableCell className="px-2 py-1.5 text-right">
                    <WeeksCell row={row} />
                  </TableCell>

                  <TableCell className="max-w-[20ch] px-2 py-1.5">
                    <EventCell aEvent={row.aEvent} />
                  </TableCell>

                  <TableCell className="px-2 py-1.5">
                    <StatusCell row={row} />
                  </TableCell>

                  <TableCell className="hidden px-2 py-1.5 text-right md:table-cell">
                    <HoursCell hours={row.weeklyHoursTarget} />
                  </TableCell>

                  <TableCell className="px-2 py-1.5">
                    <Link
                      href={`/periodization/${row.id}`}
                      className="flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronRight className="size-4" aria-hidden="true" />
                      <span className="sr-only">Abrir {row.name}</span>
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </React.Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
