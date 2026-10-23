"use client";

/**
 * mapa-del-atleta.tsx — EL MAPA DE TEMPORADA de UN ATLETA con un MES abierto
 * debajo de su tabla, como el calendario de TrainingPeaks (16-oct): las
 * semanas del mes apiladas de lunes a domingo, cada una con sus días y sus
 * entrenos, «＋» por día (el panel del hueco con las sugerencias y el
 * buscador), arrastrar para mover (también a otra semana del mes), quitar con
 * deshacer y las acciones de cada semana (duplicar, completar, al reloj,
 * .zwo, CSV) en su cabecera, con su total debajo: lo planificado frente a lo
 * HECHO (`semanas.hecho`) y su CTL · ATL · TSB (`abierto.formaDe`), como TP.
 *
 * No hay una semana propia del mapa: cada fila es la de siempre —
 * `SemanaEditable` (contexto, arrastre y hojas, UNA para todo el mes) con un
 * `MicrocycleGrid` por semana —, con las semanas, asignaciones y contexto que
 * lee `leerSemanasDelAtleta`. Es el equivalente de lo que hace el grupo con
 * sus huecos (`components/grupos/plan-del-grupo/plan-del-grupo.tsx`): quien
 * pinta las filas es un componente de cliente que recibe `filasDelMes`.
 *
 * Tras cualquier escritura la semana hace `router.refresh()`: la página vuelve
 * a leer EL MISMO mes (el de la URL) y el mapa se repinta con sus cifras nuevas.
 *
 * Solo viajan ENTERAS las semanas del mes leído (`semanas.mes`); las demás van
 * en esqueleto. Al ir a otro mes (‹ ›, «Hoy» o tocando una semana en la
 * tabla), se le pide a la página con `?mes=YYYY-MM` (`router.replace`, sin
 * historial ni salto de scroll) y mientras llega se pinta el hueco de cada
 * semana; el borrador del mapa no se pierde (se compara por contenido). Un mes
 * sin semanas del plan no se pide. Una semana que el plan no tiene sale con su
 * «＋» por día, que la crea (temporada continua, 23-oct-2026: `useCrearSemana`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";

import { indiceDeSemanas } from "@/lib/periodization/indice-de-semanas";
import { loHechoDeLaSemana } from "@/lib/periodization/resumen-de-la-semana";
import type { SemanasDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta";
import {
  MicrocycleGrid,
  SemanaCargando,
  SemanaFueraDelPlan,
  SemanasConCabecera,
} from "@/components/periodization/microcycle-grid";
import { PeriodizationDataIssuesBanner } from "@/components/periodization/periodization-data-issues-banner";
import { SemanaEditable } from "@/components/periodization/semana-editable";
import { useCrearSemana } from "@/components/periodization/use-crear-semana";
import { MapaDeTemporada, type MesAbierto, type PropsDelMapa } from "./mapa-de-temporada";

export function MapaDelAtleta({
  mapa,
  semanas,
  athleteId = null,
}: {
  /** El mapa de temporada del atleta, tal como lo monta la página. */
  mapa: Omit<PropsDelMapa, "filasDelMes">;
  /** Las semanas del plan abierto y su contexto; `null` = sin plan guardado (borrador), no hay mes que abrir. */
  semanas: SemanasDelAtleta | null;
  /** El atleta: con él, el «＋» de un día sin semana la crea (temporada continua). */
  athleteId?: string | null;
}) {
  return (
    <MapaDeTemporada
      {...mapa}
      filasDelMes={semanas ? (abierto) => <MesDelAtleta abierto={abierto} semanas={semanas} athleteId={athleteId} /> : undefined}
    />
  );
}

/** La URL de esta página pidiendo el mes `mes` (y resaltando `semana`, si es suya). */
export function urlDelMes(actual: string, mes: string, semana: string | null): string {
  const url = new URL(actual);
  url.searchParams.set("mes", mes);
  if (semana) url.searchParams.set("semana", semana);
  else url.searchParams.delete("semana");
  return `${url.pathname}${url.search}`;
}

export function MesDelAtleta({
  abierto,
  semanas,
  athleteId = null,
}: {
  abierto: MesAbierto;
  semanas: SemanasDelAtleta;
  athleteId?: string | null;
}) {
  const router = useRouter();
  const { crear: crearSemana } = useCrearSemana(athleteId ? { tipo: "atleta", id: athleteId } : null);
  const crear = crearSemana ? (dia: string) => crearSemana(dia) : undefined;
  const bloques = semanas.estado === "ok" ? semanas.bloques : null;
  const indice = React.useMemo(() => (bloques ? indiceDeSemanas(bloques) : null), [bloques]);
  const completables = React.useMemo(
    () => new Set(semanas.estado === "ok" ? semanas.semanasQueSePuedenCompletar : []),
    [semanas],
  );
  // Cada semana guardada del plan, por su lunes, con su bloque.
  const delPlan = React.useMemo(() => {
    const m = new Map<string, { bloque: NonNullable<typeof bloques>[number]; semana: NonNullable<typeof bloques>[number]["microcycles"][number] }>();
    for (const b of bloques ?? []) for (const s of b.microcycles) m.set(s.week_start, { bloque: b, semana: s });
    return m;
  }, [bloques]);

  // ¿Es éste el mes que la página leyó entero? Si no, y tiene semanas del plan,
  // se le pide (un mes sin semanas del plan no tiene nada que leer).
  const tieneSemanasDelPlan = abierto.lunes.some((l) => delPlan.has(l));
  const leido = semanas.estado === "ok" && semanas.mes === abierto.mes;
  const cargando = semanas.estado === "ok" && !leido && tieneSemanasDelPlan;
  const resaltadaDelMes = abierto.resaltada && abierto.lunes.includes(abierto.resaltada) ? abierto.resaltada : null;
  const [, pedir] = React.useTransition();
  // Lo último que se pidió: el mismo mes no se vuelve a pedir mientras llega
  // (la transición repinta, y el efecto vuelve a correr).
  const pedido = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!cargando) return;
    const url = urlDelMes(window.location.href, abierto.mes, resaltadaDelMes);
    if (pedido.current === url) return;
    pedido.current = url;
    pedir(() => router.replace(url, { scroll: false }));
  }, [cargando, abierto.mes, resaltadaDelMes, router]);

  if (semanas.estado === "error") {
    return (
      <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
        <p className="font-medium text-destructive">No se pudieron leer las semanas del plan</p>
        <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({semanas.mensaje})</p>
      </div>
    );
  }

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
      <div className="flex min-w-0 flex-col gap-3">
        {leido ? <PeriodizationDataIssuesBanner issues={semanas.dataIssues} /> : null}
        <SemanasConCabecera>
          {abierto.lunes.map((lunes) => {
            const enPlan = delPlan.get(lunes);
            // Sin semana: el «＋» la crea (temporada continua) y la página se vuelve a leer.
            if (!enPlan || !indice) return <SemanaFueraDelPlan key={lunes} lunes={lunes} mes={abierto.mes} onCrear={crear} />;
            if (!leido) return <SemanaCargando key={lunes} lunes={lunes} />;
            const { bloque, semana } = enPlan;
            return (
              <MicrocycleGrid
                key={semana.id}
                microcycle={semana}
                numero={indice.numeroEnElPlan.get(semana.id) ?? 0}
                mesoStart={bloque.start_date}
                mesoEnd={bloque.end_date}
                periodizationId={semanas.planId}
                allMicrocycles={indice.semanas}
                puedeCompletar={completables.has(semana.id)}
                horasObjetivo={abierto.horasDe(lunes)}
                forma={abierto.formaDe?.(lunes) ?? null}
                hecho={loHechoDeLaSemana(lunes, semanas.hoy, semanas.hecho)}
                lecturaFallida={semanas.dataIssues.length > 0}
                mes={abierto.mes}
                resaltada={lunes === abierto.resaltada}
                salto={abierto.salto}
              />
            );
          })}
        </SemanasConCabecera>
      </div>
    </SemanaEditable>
  );
}
