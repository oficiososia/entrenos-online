"use client";

import * as React from "react";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

interface PeriodizationDetailTabsProps {
  /** Hero de metodología (PeriodizationEditTrigger) + grid de 4 KPIs. */
  resumen: React.ReactNode;
  /** Sección de la foto del plan (PeriodizationFotoView) o hint si es null. */
  foto: React.ReactNode;
  /** Wizard de fases IA + (si hay mesos) sugerencias, propuestas, timeline y totales. */
  calendario: React.ReactNode;
  /**
   * Cola de validación del coach (Obj6, docs/specs/gaps-ui-objetivos.md · F3
   * de docs/specs/planificacion-3-capas/arquitectura.md): entrenos GENERADOS
   * (adaptados de una zona adyacente) pendientes de aceptar/editar/descartar.
   */
  porValidar: React.ReactNode;
  /** Conteo de entrenos generados pendientes, para el badge de la pestaña. */
  porValidarCount?: number;
  /** Cumplimiento de metodología o hint si no aplica. */
  cumplimiento: React.ReactNode;
}

/**
 * Client Component que organiza el contenido principal de la pantalla de
 * detalle de periodización en pestañas (Resumen, Foto, Calendario, Por
 * validar, Cumplimiento). Recibe cada bloque ya renderizado en el Server
 * Component como ReactNode, evitando prop drilling de datos server.
 *
 * La cabecera sticky y el copiloto viven FUERA de este componente.
 */
export function PeriodizationDetailTabs({
  resumen,
  foto,
  calendario,
  porValidar,
  porValidarCount,
  cumplimiento,
}: PeriodizationDetailTabsProps) {
  return (
    <Tabs defaultValue="resumen" className="w-full">
      <TabsList>
        <TabsTrigger value="resumen">Resumen</TabsTrigger>
        <TabsTrigger value="foto">Foto</TabsTrigger>
        <TabsTrigger value="calendario">Calendario</TabsTrigger>
        <TabsTrigger value="porValidar" className="gap-1.5">
          Por validar
          {porValidarCount ? (
            <span
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] font-medium tabular-nums text-primary-foreground"
              aria-hidden="true"
            >
              {porValidarCount}
            </span>
          ) : null}
        </TabsTrigger>
        <TabsTrigger value="cumplimiento">Cumplimiento</TabsTrigger>
      </TabsList>

      <TabsContent value="resumen" className="flex flex-col gap-6 pt-2">
        {resumen}
      </TabsContent>

      <TabsContent value="foto" className="flex flex-col gap-6 pt-2">
        {foto}
      </TabsContent>

      <TabsContent value="calendario" className="flex flex-col gap-6 pt-2">
        {calendario}
      </TabsContent>

      <TabsContent value="porValidar" className="flex flex-col gap-6 pt-2">
        {porValidar}
      </TabsContent>

      <TabsContent value="cumplimiento" className="flex flex-col gap-6 pt-2">
        {cumplimiento}
      </TabsContent>
    </Tabs>
  );
}
