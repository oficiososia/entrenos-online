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
  /** Cumplimiento de metodología o hint si no aplica. */
  cumplimiento: React.ReactNode;
}

/**
 * Client Component que organiza el contenido principal de la pantalla de
 * detalle de periodización en cuatro pestañas (Resumen, Foto, Calendario,
 * Cumplimiento). Recibe cada bloque ya renderizado en el Server Component
 * como ReactNode, evitando prop drilling de datos server.
 *
 * La cabecera sticky y el copiloto viven FUERA de este componente.
 */
export function PeriodizationDetailTabs({
  resumen,
  foto,
  calendario,
  cumplimiento,
}: PeriodizationDetailTabsProps) {
  return (
    <Tabs defaultValue="resumen" className="w-full">
      <TabsList>
        <TabsTrigger value="resumen">Resumen</TabsTrigger>
        <TabsTrigger value="foto">Foto</TabsTrigger>
        <TabsTrigger value="calendario">Calendario</TabsTrigger>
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

      <TabsContent value="cumplimiento" className="flex flex-col gap-6 pt-2">
        {cumplimiento}
      </TabsContent>
    </Tabs>
  );
}
