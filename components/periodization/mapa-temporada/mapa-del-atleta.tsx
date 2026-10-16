"use client";

/**
 * mapa-del-atleta.tsx — EL MAPA DE TEMPORADA de UN ATLETA con la SEMANA que se
 * toque abierta debajo de su tabla: sus siete días con sus entrenos, «＋» por
 * día (el panel del hueco con las sugerencias y el buscador), arrastrar para
 * mover, quitar con deshacer y las acciones de la semana (duplicar,
 * completar, al reloj, .zwo, CSV).
 *
 * No hay una semana propia del mapa: es la MISMA de la vista de semanas de
 * `/periodization/[id]` — `SemanaEditable` (contexto, arrastre y hojas) con
 * `MicrocycleGrid` (la fila de la semana) —, con las semanas, asignaciones y
 * contexto que lee `leerSemanasDelAtleta`. Es el equivalente de lo que hace el
 * grupo con sus huecos (`components/grupos/plan-del-grupo/plan-del-grupo.tsx`):
 * quien pinta la semana es un componente de cliente que recibe `debajoDeLaSemana`.
 *
 * Tras cualquier escritura la semana hace `router.refresh()`: la página vuelve
 * a leer y el mapa se repinta con sus cifras nuevas.
 *
 * Solo viaja ENTERA la semana abierta (`semanas.abierta`); las demás van en
 * esqueleto. Al tocar otra, se pide a la página con `?semana=<lunes>`
 * (`router.replace`, sin historial ni salto de scroll) y mientras llega se
 * pinta la fila vacía; el borrador del mapa no se pierde (se compara por
 * contenido) y un `router.refresh()` vuelve a leer la misma semana.
 */

import * as React from "react";
import { useRouter } from "next/navigation";

import { indiceDeSemanas } from "@/lib/periodization/indice-de-semanas";
import type { SemanasDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta";
import { MicrocycleGrid, SemanasConCabecera } from "@/components/periodization/microcycle-grid";
import { PeriodizationDataIssuesBanner } from "@/components/periodization/periodization-data-issues-banner";
import { SemanaEditable } from "@/components/periodization/semana-editable";
import { MapaDeTemporada, type PropsDelMapa } from "./mapa-de-temporada";

export function MapaDelAtleta({
  mapa,
  semanas,
}: {
  /** El mapa de temporada del atleta, tal como lo monta la página. */
  mapa: Omit<PropsDelMapa, "debajoDeLaSemana">;
  /** Las semanas del plan abierto y su contexto; `null` = sin plan guardado (borrador), no hay semana que abrir. */
  semanas: SemanasDelAtleta | null;
}) {
  return (
    <MapaDeTemporada
      {...mapa}
      debajoDeLaSemana={
        semanas
          ? (lunes, horasDeLaSemana) => (
              <SemanaDelAtleta key={lunes} lunes={lunes} horasDeLaSemana={horasDeLaSemana} semanas={semanas} />
            )
          : undefined
      }
    />
  );
}

function SemanaDelAtleta({
  lunes,
  horasDeLaSemana,
  semanas,
}: {
  lunes: string;
  /** Las horas que el mapa prevé para esta semana (con el borrador aplicado), o `null`. */
  horasDeLaSemana: number | null;
  semanas: SemanasDelAtleta;
}) {
  const router = useRouter();
  const bloques = semanas.estado === "ok" ? semanas.bloques : null;
  const indice = React.useMemo(() => (bloques ? indiceDeSemanas(bloques) : null), [bloques]);
  const completables = React.useMemo(
    () => new Set(semanas.estado === "ok" ? semanas.semanasQueSePuedenCompletar : []),
    [semanas],
  );
  // ¿Es ésta la semana que la página leyó entera? Si no, se le pide — si es
  // una semana guardada del plan (una que el borrador aún no ha guardado no
  // tiene nada que leer: se pinta «—»).
  const existe = bloques?.some((b) => b.microcycles.some((s) => s.week_start === lunes)) ?? false;
  const leida = semanas.estado === "ok" && semanas.abierta === lunes;
  const [, pedir] = React.useTransition();
  React.useEffect(() => {
    if (semanas.estado !== "ok" || leida || !existe) return;
    const url = new URL(window.location.href);
    url.searchParams.set("semana", lunes);
    pedir(() => router.replace(`${url.pathname}${url.search}`, { scroll: false }));
  }, [lunes, leida, existe, semanas.estado, router]);

  if (semanas.estado === "error") {
    return (
      <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
        <p className="font-medium text-destructive">No se pudieron leer las semanas del plan</p>
        <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({semanas.mensaje})</p>
      </div>
    );
  }

  const bloque = semanas.bloques.find((b) => b.microcycles.some((s) => s.week_start === lunes));
  const semana = bloque?.microcycles.find((s) => s.week_start === lunes);
  const { contexto } = semanas;

  return (
    <SemanaEditable
      periodizationId={semanas.planId}
      bloques={semanas.bloques}
      athleteLevels={semanas.athleteLevels}
      userSessions={contexto.userSessions}
      athleteZones={contexto.athleteZones}
      warmupOptions={contexto.warmupOptions}
      cooldownOptions={contexto.cooldownOptions}
      escaleras={contexto.escaleras}
      hechoPorAsignacion={contexto.hechoPorAsignacion}
      unreadByAssignment={contexto.unreadByAssignment}
      grupoPorAsignacion={contexto.grupoPorAsignacion}
    >
      <section
        aria-label="Semana"
        data-semana-abierta={lunes}
        className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3"
      >
        <PeriodizationDataIssuesBanner issues={semanas.dataIssues} />
        {existe && !leida ? (
          <p data-semana-cargando className="h-24 animate-pulse rounded-md bg-muted/40" aria-busy="true" />
        ) : bloque && semana && indice ? (
          <SemanasConCabecera>
            <MicrocycleGrid
              microcycle={semana}
              numero={indice.numeroEnElPlan.get(semana.id) ?? 0}
              mesoStart={bloque.start_date}
              mesoEnd={bloque.end_date}
              periodizationId={semanas.planId}
              allMicrocycles={indice.semanas}
              puedeCompletar={completables.has(semana.id)}
              horasObjetivo={horasDeLaSemana}
              lecturaFallida={semanas.dataIssues.length > 0}
            />
          </SemanasConCabecera>
        ) : (
          <p className="text-sm text-muted-foreground">—</p>
        )}
      </section>
    </SemanaEditable>
  );
}
