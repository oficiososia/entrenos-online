/**
 * pantalla-de-temporada.tsx — LA PANTALLA PROPIA DE TEMPORADA, la misma para
 * un grupo y para un atleta (decisiones 3 y 4 de
 * docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md; mockup «Temporada»):
 *
 *   cabecera  ← Temporada del equipo · «Nombre · Temporada 2027» · Ficha · Editar bloques · Exportar
 *             (el atleta trae la de su ficha en `cabecera`, y entonces las
 *             carreras, Editar bloques y Exportar van a la barra de herramientas)
 *   barra     UNA fila: el reloj, la carrera A y lo de la cabecera si no cabe en ella
 *   mapa      filas de serie + capas (`MapaDeLaTemporada`)
 *   semana    UNA sola abierta debajo; su cuerpo lo pone el dueño (`semana`)
 *
 * Lo que cambia entre grupo y atleta es solo el cuerpo de la semana y los
 * enlaces: lo montan `app/(app)/temporada/atleta/[id]/page.tsx` y
 * `app/(app)/temporada/grupo/[id]/page.tsx`. De servidor.
 */

import type * as React from "react";
import { Transicion } from "@/components/ui/transicion";
import Link from "next/link";
import { ChevronDown, ChevronLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  CabeceraDeMarca,
  claseBotonTextoDeCabecera,
  clasePastillaMeta,
} from "@/components/layout/cabecera-de-marca";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { MapaDeLaTemporada, nombreDeViajeDeSemana } from "./mapa-de-la-temporada";
import type { Capa, ColumnaDelMapa } from "@/lib/temporada/mapa";

export const RUTA_TEMPORADA_DEL_EQUIPO = "/athletes?vista=temporada";

export function PantallaDeTemporada({
  titulo,
  fichaHref,
  editarBloquesHref,
  periodizationId,
  avisos,
  acciones,
  arriba,
  pestanas,
  cabecera,
  mapa,
  semana,
}: {
  /** «Grupo Avanzado · Temporada 2027» */
  titulo: string;
  /** La ficha del dueño, a un clic. */
  fichaHref: string;
  /** El mapa de siempre, para cambiar los bloques (hasta que la fase 7/8 lo traiga aquí). */
  editarBloquesHref: string | null;
  /** El plan abierto (para Exportar); null = sin temporada. */
  periodizationId: string | null;
  /** Avisos de lectura que no tumban la pantalla. */
  avisos?: readonly string[];
  /** Lo que va primero en la cabecera (el estado del reloj). */
  acciones?: React.ReactNode;
  /** Lo que va encima del mapa (avisos del grupo, la carrera A). */
  arriba?: React.ReactNode;
  /** Bajo la cabecera: las pestañas de la ficha del atleta (con Temporada marcada). */
  pestanas?: React.ReactNode;
  /** La cabecera de la ficha del atleta (con sus pestañas): sustituye a la de marca y a `pestanas`. */
  cabecera?: React.ReactNode;
  mapa: { ruta: string; columnas: readonly ColumnaDelMapa[]; abierta: string | null; capas: readonly Capa[] } | null;
  /** El cuerpo de la semana abierta (o el estado vacío). */
  semana: React.ReactNode;
}) {
  // Cuántas carreras caen en la temporada: la pastilla Meta de la cabecera.
  const carreras = mapa ? mapa.columnas.reduce((n, c) => n + c.carreras.length, 0) : 0;
  const pastilla =
    carreras > 0 ? (
      <span className={cabecera ? "inline-flex min-h-8 items-center rounded-full bg-secondary px-3 text-sm font-medium tabular-nums" : clasePastillaMeta}>
        {carreras} {carreras === 1 ? "carrera" : "carreras"}
      </span>
    ) : null;
  const claseEnlace = cabecera
    ? "inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium hover:bg-muted foco"
    : claseBotonTextoDeCabecera;
  const editar = editarBloquesHref ? (
    <Link href={editarBloquesHref} className={claseEnlace}>
      Editar bloques
    </Link>
  ) : null;
  const exportar = periodizationId ? (
    <Popover>
      <PopoverTrigger className={claseEnlace}>
        Exportar
        <ChevronDown className="size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-56 flex-col gap-1 p-2">
        <ZwoExportButton
          type="periodization"
          periodizationId={periodizationId}
          label="Entrenos .zwo (TrainingPeaks)"
          variant="ghost"
          size="default"
          className="min-h-11 justify-start"
        />
        <CsvExportButton
          type="periodization"
          periodizationId={periodizationId}
          label="Hoja CSV"
          variant="ghost"
          size="default"
          className="min-h-11 justify-start"
        />
      </PopoverContent>
    </Popover>
  ) : null;
  const deLaCabecera = cabecera && (pastilla || editar || exportar);
  return (
    <div
      className={
        cabecera
          ? "mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3 px-4 py-3 sm:px-6"
          : "mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3.5 px-4 py-4 sm:px-6"
      }
    >
      {cabecera ?? (
        <CabeceraDeMarca
          comoH1
          idTitulo="titulo-de-temporada"
          titulo={<span className="block truncate">{titulo}</span>}
          antes={
            <Link
              href={RUTA_TEMPORADA_DEL_EQUIPO}
              className="-ml-1 inline-flex min-h-9 items-center gap-0.5 self-start font-semibold text-white hover:underline pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-white"
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
              Temporada del equipo
            </Link>
          }
          acciones={
            <>
              {pastilla}
              <Link href={fichaHref} className={claseBotonTextoDeCabecera}>
                Ficha
              </Link>
              {editar}
              {exportar}
            </>
          }
        />
      )}

      {cabecera ? (
        // La cabecera de la ficha titula con el nombre: el año de la temporada, para lectores de pantalla.
        <h2 className="sr-only">{titulo}</h2>
      ) : (
        pestanas
      )}

      {acciones || deLaCabecera ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-card px-3 py-1.5 shadow-tarjeta"
        >
          {acciones}
          {deLaCabecera ? (
            <div className="ml-auto flex flex-wrap items-center gap-1">
              {pastilla}
              <Link href={RUTA_TEMPORADA_DEL_EQUIPO} className={claseEnlace}>
                Temporada del equipo
              </Link>
              {editar}
              {exportar}
            </div>
          ) : null}
        </div>
      ) : null}

      {avisos && avisos.length > 0 ? (
        <ul role="status" className="flex flex-col gap-1 rounded-xl bg-aviso-tinte px-4 py-2.5 text-sm text-aviso">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}

      {arriba}
      {mapa ? <MapaDeLaTemporada {...mapa} /> : null}
      {/* La semana abierta sale del trozo de bloque que se tocó en el mapa
          (mismo nombre, clase `viaje`) y la que se cierra vuelve a su
          columna; sin pareja (sin semana o sin View Transitions), funde. */}
      <Transicion
        key={mapa?.abierta ?? "sin-semana"}
        name={mapa?.abierta ? nombreDeViajeDeSemana(mapa.abierta) : undefined}
        share="viaje"
        enter="fundido"
        exit="fundido"
        default="none"
      >
        <div className="flex min-w-0 flex-col">{semana}</div>
      </Transicion>
    </div>
  );
}

/** El error de lectura, con qué hacer. */
export function ErrorDeTemporada({ mensaje }: { mensaje: string }) {
  return (
    <div role="alert" className="rounded-xl bg-card px-4 py-3 text-sm shadow-tarjeta">
      <p className="font-medium text-destructive">No se pudo leer la temporada</p>
      <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({mensaje})</p>
    </div>
  );
}

/** Sin temporada: lleva al borrador de siempre (hasta la fase 7, «Nueva temporada»). */
export function SinTemporada({ crearHref }: { crearHref: string }) {
  return (
    <section className="flex flex-col items-start gap-3 rounded-xl bg-card px-5 py-6 shadow-tarjeta">
      <p className="text-sm font-medium">Todavía no tiene temporada.</p>
      <Button className="min-h-11" render={<Link href={crearHref} />}>
        Crear temporada
      </Button>
    </section>
  );
}
