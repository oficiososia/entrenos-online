"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

/** Pestañas válidas — deben calzar 1:1 con los `value` de los TabsTrigger de abajo. */
const TAB_VALUES = [
  "resumen",
  "foto",
  "calendario",
  "porValidar",
  "cumplimiento",
] as const;
type TabValue = (typeof TAB_VALUES)[number];
const DEFAULT_TAB: TabValue = "resumen";

function isTabValue(value: string | null): value is TabValue {
  return !!value && (TAB_VALUES as readonly string[]).includes(value);
}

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
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // FIX C (Review 2.0, P2): la pestaña activa vivía SOLO en el estado no
  // controlado de <Tabs defaultValue="resumen">, así que cualquier re-render
  // que perdiera el estado del cliente (p.ej. el router.refresh() que dispara
  // el quick-add del calendario al asignar un entreno) hacía que la página
  // "volviera" a Resumen. Ahora la pestaña vive en la URL (?tab=…), que
  // sobrevive al refresh porque es la MISMA URL antes y después. Resumen
  // sigue siendo el default: ausente el param (o con un valor desconocido),
  // cae a "resumen" — los enlaces existentes a /periodization/[id] sin
  // querystring no cambian de comportamiento.
  const tabParam = searchParams.get("tab");
  const activeTab: TabValue = isTabValue(tabParam) ? tabParam : DEFAULT_TAB;

  function handleTabChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    // Mantenemos la URL limpia cuando se vuelve al default, en vez de
    // acumular "?tab=resumen" — así el link "de toda la vida" a la página
    // sigue siendo indistinguible de "hacer click en Resumen".
    if (!value || value === DEFAULT_TAB) {
      params.delete("tab");
    } else {
      params.set("tab", value);
    }
    const query = params.toString();
    // API nativa de historial, NO router.replace(): Next la integra con el
    // App Router (sincroniza useSearchParams sin recargar — ver
    // node_modules/next/dist/docs/01-app/01-getting-started/
    // 04-linking-and-navigating.md § "Native History API"). router.replace()
    // habría refetcheado el payload RSC completo de esta página (pesada: ~12
    // queries en paralelo, con historial de statement_timeout 57014) en CADA
    // click de pestaña; replaceState es shallow e instantáneo. `replaceState`
    // (no `pushState`): cambiar de pestaña no debe apilar historial — "atrás"
    // debe salir de la página, no deshacer clicks de tab. Tampoco toca el
    // scroll. (El scroll DENTRO de la pestaña tras el router.refresh() del
    // quick-add no se restaura a su valor exacto — conservar la pestaña es la
    // mejora central pedida; restaurar el offset exacto exigiría persistirlo
    // por pestaña y no lo hace este fix.)
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  }

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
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
