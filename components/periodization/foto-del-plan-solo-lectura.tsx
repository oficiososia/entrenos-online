/**
 * foto-del-plan-solo-lectura.tsx — LA FOTO DE UN PLAN, SOLO PARA MIRAR: la hoja
 * del plan (`periodization-foto.tsx`) con cada celda en texto plano, las filas
 * PLAN y de zona contadas desde lo que hay puesto en el calendario y, de todo
 * lo editable, solo la «Nota de la semana». Sin barra de relleno ni ajustes.
 *
 * Es el par de `lib/periodization/foto-del-plan.ts`: la página llama a
 * `cargarFotoDelPlan(planId)` y le pasa el resultado aquí. Es de servidor
 * (no lleva `"use client"`): solo reparte la Foto ya leída a la vista de
 * cliente. No sabe de rutas ni de dueños, así que vale para el lado «Foto» de
 * cualquier pantalla con el id del plan.
 */

import * as React from "react";

import type { FotoDelPlanLeida } from "@/lib/periodization/foto-del-plan";
import { PeriodizationFotoView } from "./periodization-foto";

export function FotoDelPlanSoloLectura({ leida }: { leida: FotoDelPlanLeida }) {
  if (leida.estado === "no_existe") return null;
  if (leida.estado === "error") {
    return (
      <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
        <p className="font-medium text-destructive">No se pudo leer la foto del plan</p>
        <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({leida.mensaje})</p>
      </div>
    );
  }
  return <PeriodizationFotoView data={leida.foto} mostrarTest={leida.mostrarTest} soloLectura />;
}
