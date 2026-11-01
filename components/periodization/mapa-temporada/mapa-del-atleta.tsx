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
 *
 * El mes que CRUZA de temporada (noviembre abre con la semana del 26-oct, del
 * contenedor anterior): las semanas de las temporadas vecinas que la página
 * leyó para ese mes (`vecinas`) se pintan con SU plan —su `SemanaEditable`,
 * su índice, sus acciones—, en tramos (`tramosDelMes`). Sin costura: ninguna
 * semana que existe sale como «sin semana».
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { indiceDeSemanas } from "@/lib/periodization/indice-de-semanas";
import { tramosDelMes } from "@/lib/periodization/mapa-temporada/semanas-del-atleta";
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
  vecinas,
  athleteId = null,
}: {
  /** El mapa de temporada del atleta, tal como lo monta la página. */
  mapa: Omit<PropsDelMapa, "filasDelMes">;
  /** Las semanas del plan abierto y su contexto; `null` = sin plan guardado (borrador), no hay mes que abrir. */
  semanas: SemanasDelAtleta | null;
  /** Las semanas del mes de las temporadas vecinas (otro contenedor), leídas para el mismo mes. */
  vecinas?: SemanasDelAtleta[];
  /** El atleta: con él, el «＋» de un día sin semana la crea (temporada continua). */
  athleteId?: string | null;
}) {
  return (
    <MapaDeTemporada
      {...mapa}
      filasDelMes={
        semanas ? (abierto) => <MesDelAtleta abierto={abierto} semanas={semanas} vecinas={vecinas} athleteId={athleteId} /> : undefined
      }
    />
  );
}

type SemanasLeidas = Extract<SemanasDelAtleta, { estado: "ok" }>;
type BloqueLeido = SemanasLeidas["bloques"][number];

/** Lo que cada plan del mes aporta: su índice y sus semanas por lunes. */
function fuenteDelMes(s: SemanasLeidas) {
  const indice = indiceDeSemanas(s.bloques);
  const porLunes = new Map<string, { bloque: BloqueLeido; semana: BloqueLeido["microcycles"][number] }>();
  for (const b of s.bloques) for (const x of b.microcycles) porLunes.set(x.week_start, { bloque: b, semana: x });
  return { s, indice, porLunes, completables: new Set(s.semanasQueSePuedenCompletar) };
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
  vecinas = SIN_VECINAS,
  athleteId = null,
}: {
  abierto: MesAbierto;
  semanas: SemanasDelAtleta;
  vecinas?: SemanasDelAtleta[];
  athleteId?: string | null;
}) {
  const router = useRouter();
  const { crear: crearSemana } = useCrearSemana(athleteId ? { tipo: "atleta", id: athleteId } : null);
  const crear = crearSemana ? (dia: string) => crearSemana(dia) : undefined;
  // Cada plan del mes (el abierto primero, luego las vecinas leídas), con sus semanas por lunes.
  const fuentes = React.useMemo(
    () => [semanas, ...vecinas].filter((x): x is SemanasLeidas => x.estado === "ok").map(fuenteDelMes),
    [semanas, vecinas],
  );

  // ¿Es éste el mes que la página leyó entero? Si no, y tiene semanas de algún
  // plan, se le pide (un mes sin semanas no tiene nada que leer).
  const tieneSemanasDelPlan = abierto.lunes.some((l) => fuentes.some((f) => f.porLunes.has(l)));
  const leido = semanas.estado === "ok" && semanas.mes === abierto.mes;
  const cargando = semanas.estado === "ok" && !leido && tieneSemanasDelPlan;
  const resaltadaDelMes = abierto.resaltada && abierto.lunes.includes(abierto.resaltada) ? abierto.resaltada : null;
  const [pidiendo, pedir] = React.useTransition();
  // Mientras llega el mes pedido, el calendario se atenúa y lo dice: unos días
  // vacíos con «Añadir» parecerían un plan vacío.
  const ocupado = pidiendo || cargando;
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

  const tramos = tramosDelMes(
    abierto.lunes,
    fuentes.map((f) => f.porLunes),
  );

  return (
    <div className="flex min-w-0 flex-col gap-3" aria-busy={ocupado}>
      {leido ? <PeriodizationDataIssuesBanner issues={semanas.dataIssues} /> : null}
      {ocupado ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Cargando el mes…
        </p>
      ) : null}
      <div className={ocupado ? "pointer-events-none opacity-50 transition-opacity" : "transition-opacity"}>
      <SemanasConCabecera>
        {tramos.map((t) => {
          const f = t.fuente == null ? null : fuentes[t.fuente]!;
          // Sin semana: el «＋» la crea (temporada continua) y la página se vuelve a leer.
          if (!f) return t.lunes.map((l) => <SemanaFueraDelPlan key={l} lunes={l} mes={abierto.mes} onCrear={crear} />);
          // De este mes la página aún no ha leído las semanas enteras (se le acaban de pedir).
          if (!leido || f.s.mes !== abierto.mes) return t.lunes.map((l) => <SemanaCargando key={l} lunes={l} />);
          const { contexto } = f.s;
          return (
            <SemanaEditable
              key={`${f.s.planId}-${t.lunes[0]}`}
              dndId={f.s === semanas ? "plan-semanas" : `plan-semanas-${f.s.planId}`}
              periodizationId={f.s.planId}
              bloques={f.s.bloques}
              athleteLevels={f.s.athleteLevels}
              userSessions={contexto.userSessions}
              athleteZones={contexto.athleteZones}
              warmupOptions={contexto.warmupOptions}
              cooldownOptions={contexto.cooldownOptions}
              escaleras={contexto.escaleras}
              hechoPorAsignacion={contexto.hechoPorAsignacion}
              unreadByAssignment={contexto.unreadByAssignment}
              grupoPorAsignacion={contexto.grupoPorAsignacion}
            >
              <div className="flex flex-col gap-2" data-plan-del-tramo={f.s.planId}>
                {t.lunes.map((lunes) => {
                  const { bloque, semana } = f.porLunes.get(lunes)!;
                  return (
                    <MicrocycleGrid
                      key={semana.id}
                      microcycle={semana}
                      numero={f.indice.numeroEnElPlan.get(semana.id) ?? 0}
                      mesoStart={bloque.start_date}
                      mesoEnd={bloque.end_date}
                      periodizationId={f.s.planId}
                      allMicrocycles={f.indice.semanas}
                      puedeCompletar={f.completables.has(semana.id)}
                      horasObjetivo={f.s === semanas ? abierto.horasDe(lunes) : null}
                      forma={f.s === semanas ? (abierto.formaDe?.(lunes) ?? null) : null}
                      hecho={loHechoDeLaSemana(lunes, semanas.hoy, semanas.hecho)}
                      lecturaFallida={f.s.dataIssues.length > 0}
                      mes={abierto.mes}
                      resaltada={lunes === abierto.resaltada}
                      salto={abierto.salto}
                    />
                  );
                })}
              </div>
            </SemanaEditable>
          );
        })}
      </SemanasConCabecera>
      </div>
    </div>
  );
}

const SIN_VECINAS: SemanasDelAtleta[] = [];
