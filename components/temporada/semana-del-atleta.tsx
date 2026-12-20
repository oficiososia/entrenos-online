"use client";

/**
 * semana-del-atleta.tsx — LA SEMANA ABIERTA de la Temporada de un atleta
 * (mockup «Temporada», mitad de abajo): siete días con tarjetas de dos líneas
 * y su estado de cumplimiento, «＋» en cada día, «Duplicar semana» y
 * «Rellenar la semana».
 *
 * Las escrituras son las de siempre, sin una segunda implementación:
 *   · «＋» y tocar una sesión → el panel de añadir y la ficha de la sesión de
 *     `SemanaEditable` (components/periodization/semana-editable.tsx), que es
 *     el proveedor del arrastre y de los paneles;
 *   · «Duplicar semana» → `DuplicateWeekDialog` (con su «Progresar»);
 *   · «Rellenar la semana» → por ahora sus orígenes que ya funcionan: la
 *     semana tipo del bloque (`PonerLaSemana`) y copiar la semana anterior
 *     (`DuplicateWeekDialog` hacia esta). Foto e IA llegan en la fase 5
 *     (docs/periodizacion-plan.md).
 *
 * Lo pinta `lib/temporada/semana.ts` (puro). Lo monta la página
 * `app/(app)/temporada/atleta/[id]/page.tsx`.
 */

import * as React from "react";
import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import type { AssignmentRow } from "@/lib/periodization/queries";
import type { BloqueDeSemanas } from "@/lib/periodization/indice-de-semanas";
import type { ContextoDeLaSemanaDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta";
import { diasDeLaSemana, horasDeLasAsignaciones, type TarjetaDeSesion } from "@/lib/temporada/semana";
import type { EstadoDeCumplimiento } from "@/lib/temporada/cumplimiento";
import { rotuloDeLaSemana, textoDeHorasLargo } from "@/lib/temporada/mapa";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SemanaEditable } from "@/components/periodization/semana-editable";
import { useTimeline } from "@/components/periodization/timeline-context";
import { DuplicateWeekDialog } from "@/components/periodization/duplicate-week-dialog";
import { PonerLaSemana } from "@/components/periodization/mapa-temporada/poner-la-semana";

export interface SemanaDelAtletaProps {
  planId: string;
  /** Los bloques del plan con sus semanas (la abierta, con sus asignaciones). */
  bloques: readonly BloqueDeSemanas[];
  athleteLevels: Record<string, number>;
  contexto: ContextoDeLaSemanaDelAtleta;
  /** El lunes de la semana abierta. */
  lunes: string;
  /** Nº de la semana en la temporada (1-based), si se sabe. */
  numero: number | null;
  /** Nombre del bloque de la semana y su etiqueta corta («Base · carga»). */
  bloque: { id: string; nombre: string; etiqueta: string } | null;
  /** La semana de antes, con cuántas sesiones tiene (la cuenta la página: puede ser de otro mes). */
  anterior: { id: string; week_start: string; sesiones: number } | null;
  hoy: string;
}

const BORDE_POR_ESTADO: Record<EstadoDeCumplimiento, string> = {
  hecha: "border-green-500/60",
  parcial: "border-amber-400/80",
  no_hecha: "border-destructive/60",
  hoy: "border-foreground/60",
  prevista: "border-border",
  opcional: "border-dashed border-border",
};

const TEXTO_POR_ESTADO: Record<EstadoDeCumplimiento, string> = {
  hecha: "text-green-700 dark:text-green-400",
  parcial: "text-amber-700 dark:text-amber-300",
  no_hecha: "text-destructive",
  hoy: "text-foreground",
  prevista: "text-muted-foreground",
  opcional: "text-muted-foreground",
};

const PUNTO: Record<string, string> = {
  natacion: "bg-discipline-natacion",
  ciclismo: "bg-discipline-ciclismo",
  carrera: "bg-discipline-carrera",
};

export function SemanaDelAtleta(props: SemanaDelAtletaProps) {
  const { planId, bloques, contexto, lunes } = props;
  const semanas = React.useMemo(
    () => bloques.flatMap((b) => b.microcycles).sort((a, b) => a.week_start.localeCompare(b.week_start)),
    [bloques],
  );
  const microciclo = semanas.find((m) => m.week_start === lunes) ?? null;
  const asignaciones: AssignmentRow[] = microciclo?.assignments ?? [];
  const horas = horasDeLasAsignaciones(asignaciones, contexto.hechoPorAsignacion);
  const todas = semanas.map((m) => ({ id: m.id, week_start: m.week_start }));

  return (
    <section aria-label="Semana abierta" className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-base font-semibold">{rotuloDeLaSemana(lunes, props.numero)}</h2>
        {props.bloque ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{props.bloque.etiqueta}</span>
        ) : null}
        <span className="text-sm text-muted-foreground">
          {textoDeHorasLargo(horas.previstas)} previstas
          {horas.hechas > 0 ? ` · ${textoDeHorasLargo(horas.hechas)} hechas` : ""}
        </span>
        {microciclo ? (
          <div className="ml-auto flex flex-wrap gap-2">
            <DuplicateWeekDialog
              sourceMicrocycleId={microciclo.id}
              sourceWeekStart={microciclo.week_start}
              sourceAssignmentsCount={asignaciones.length}
              allMicrocycles={todas}
            />
            <RellenarLaSemana
              planId={planId}
              microcicloId={microciclo.id}
              bloque={props.bloque}
              anterior={props.anterior}
              destino={microciclo.id}
              todas={todas}
            />
          </div>
        ) : null}
      </div>

      {microciclo ? (
        <SemanaEditable
          periodizationId={planId}
          bloques={bloques}
          athleteLevels={props.athleteLevels}
          userSessions={contexto.userSessions}
          athleteZones={contexto.athleteZones}
          warmupOptions={contexto.warmupOptions}
          cooldownOptions={contexto.cooldownOptions}
          escaleras={contexto.escaleras}
          hechoPorAsignacion={contexto.hechoPorAsignacion}
          unreadByAssignment={contexto.unreadByAssignment}
          grupoPorAsignacion={contexto.grupoPorAsignacion}
          dndId="temporada-semana"
        >
          <DiasDeLaSemana microcicloId={microciclo.id} asignaciones={asignaciones} {...props} />
        </SemanaEditable>
      ) : (
        <p className="text-sm text-muted-foreground">Esta semana aún no existe en la temporada.</p>
      )}
    </section>
  );
}

function DiasDeLaSemana({
  microcicloId,
  asignaciones,
  lunes,
  contexto,
  hoy,
}: SemanaDelAtletaProps & { microcicloId: string; asignaciones: AssignmentRow[] }) {
  const { openHueco, openDetailSheet } = useTimeline();
  const porId = React.useMemo(() => new Map(asignaciones.map((a) => [a.id, a])), [asignaciones]);
  const grupo = contexto.grupoPorAsignacion;
  const dias = diasDeLaSemana({
    lunes,
    asignaciones,
    hechoPorAsignacion: contexto.hechoPorAsignacion,
    delGrupo: (id) => Boolean(grupo && grupo[id]),
    hoy,
  });
  return (
    <ol className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-7">
      {dias.map((d) => (
        <li
          key={d.fecha}
          className={cn("flex min-h-36 min-w-0 flex-col gap-1.5 rounded-xl bg-muted/40 p-2", d.esHoy && "ring-1 ring-foreground/40")}
        >
          <span className="text-xs text-muted-foreground">
            {d.rotulo}
            {d.esHoy ? <span className="ml-1 font-semibold text-foreground">hoy</span> : null}
          </span>
          {d.sesiones.map((s) => (
            <Tarjeta key={s.id} sesion={s} onAbrir={() => {
              const a = porId.get(s.id);
              if (a) openDetailSheet(a);
            }} />
          ))}
          <button
            type="button"
            onClick={() => openHueco(microcicloId, d.fecha)}
            aria-label={`Añadir sesión el ${d.rotulo}`}
            className="mt-auto flex h-8 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 foco"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ol>
  );
}

function Tarjeta({ sesion: s, onAbrir }: { sesion: TarjetaDeSesion; onAbrir: () => void }) {
  const estado = s.cumplimiento.estado;
  const etiquetas = [s.etiqueta, s.delGrupo ? "Del grupo" : ""].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={onAbrir}
      data-estado={estado}
      className={cn(
        "flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-2 py-1.5 text-left hover:bg-muted/60 foco",
        BORDE_POR_ESTADO[estado],
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className={cn("size-2 shrink-0 rounded-full", (s.disciplina && PUNTO[s.disciplina]) || "bg-muted-foreground/60")} aria-hidden="true" />
        <span className="truncate text-xs font-semibold">{s.titulo}</span>
      </span>
      {s.detalle ? <span className="truncate font-mono text-[11px] text-muted-foreground">{s.detalle}</span> : null}
      {etiquetas ? <span className={cn("text-[11px]", TEXTO_POR_ESTADO[estado])}>{etiquetas}</span> : null}
    </button>
  );
}

function RellenarLaSemana({
  planId,
  microcicloId,
  bloque,
  anterior,
  destino,
  todas,
}: {
  planId: string;
  microcicloId: string;
  bloque: SemanaDelAtletaProps["bloque"];
  anterior: { id: string; week_start: string; sesiones: number } | null;
  destino: string;
  todas: Array<{ id: string; week_start: string }>;
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button className="min-h-11">Rellenar la semana</Button>} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rellenar la semana</DialogTitle>
          <DialogDescription>Elige de dónde sale. Antes de escribir verás lo que va a quedar.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-3">
          {bloque ? (
            <li className="flex items-center justify-between gap-3">
              <span className="text-sm">
                <span className="font-medium">Semana tipo</span>
                <span className="block text-muted-foreground">La del bloque {bloque.nombre}</span>
              </span>
              <PonerLaSemana planId={planId} mesocicloId={bloque.id} titulo={bloque.nombre} semanaInicialId={microcicloId} etiqueta="Usar" />
            </li>
          ) : null}
          {anterior ? (
            <li className="flex items-center justify-between gap-3">
              <span className="text-sm">
                <span className="font-medium">Copiar otra semana</span>
                <span className="block text-muted-foreground">La anterior, con «Progresar» si quieres</span>
              </span>
              <DuplicateWeekDialog
                sourceMicrocycleId={anterior.id}
                sourceWeekStart={anterior.week_start}
                sourceAssignmentsCount={anterior.sesiones}
                allMicrocycles={todas}
                initialTargetId={destino}
                initialCuantas={1}
                triggerLabel="Copiar"
              />
            </li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
