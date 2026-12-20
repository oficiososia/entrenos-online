/**
 * pantalla-de-temporada.tsx — LA PANTALLA PROPIA DE TEMPORADA, la misma para
 * un grupo y para un atleta (decisiones 3 y 4 de
 * docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md; mockup «Temporada»):
 *
 *   cabecera  ← Temporada del equipo · «Nombre · Temporada 2027» · Ficha · Editar bloques · Exportar
 *   mapa      filas de serie + capas (`MapaDeLaTemporada`)
 *   semana    UNA sola abierta debajo; su cuerpo lo pone el dueño (`semana`)
 *
 * Lo que cambia entre grupo y atleta es solo el cuerpo de la semana y los
 * enlaces: lo montan `app/(app)/temporada/atleta/[id]/page.tsx` y
 * `app/(app)/temporada/grupo/[id]/page.tsx`. De servidor.
 */

import type * as React from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { MapaDeLaTemporada } from "./mapa-de-la-temporada";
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
  mapa: { ruta: string; columnas: readonly ColumnaDelMapa[]; abierta: string | null; capas: readonly Capa[] } | null;
  /** El cuerpo de la semana abierta (o el estado vacío). */
  semana: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3.5 px-4 py-4 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            href={RUTA_TEMPORADA_DEL_EQUIPO}
            className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-11 foco"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Temporada del equipo
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight">{titulo}</h1>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {acciones}
          <Button variant="outline" className="min-h-11" render={<Link href={fichaHref} />}>
            Ficha
          </Button>
          {editarBloquesHref ? (
            <Button variant="outline" className="min-h-11" render={<Link href={editarBloquesHref} />}>
              Editar bloques
            </Button>
          ) : null}
          {periodizationId ? (
            <Popover>
              <PopoverTrigger
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium hover:bg-muted foco"
              >
                Exportar
                <ChevronDown className="size-3.5" aria-hidden="true" />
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
          ) : null}
        </div>
      </header>

      {avisos && avisos.length > 0 ? (
        <ul role="status" className="flex flex-col gap-1 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}

      {arriba}
      {mapa ? <MapaDeLaTemporada {...mapa} /> : null}
      {semana}
    </div>
  );
}

/** El error de lectura, con qué hacer. */
export function ErrorDeTemporada({ mensaje }: { mensaje: string }) {
  return (
    <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
      <p className="font-medium text-destructive">No se pudo leer la temporada</p>
      <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({mensaje})</p>
    </div>
  );
}

/** Sin temporada: lleva al borrador de siempre (hasta la fase 7, «Nueva temporada»). */
export function SinTemporada({ crearHref }: { crearHref: string }) {
  return (
    <section className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-border bg-card px-5 py-6">
      <p className="text-sm font-medium">Todavía no tiene temporada.</p>
      <Button className="min-h-11" render={<Link href={crearHref} />}>
        Crear temporada
      </Button>
    </section>
  );
}
