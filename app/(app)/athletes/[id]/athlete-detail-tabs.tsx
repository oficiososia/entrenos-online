"use client";

/**
 * Envoltorio cliente para las pestañas del perfil del atleta.
 *
 * El `page.tsx` es un Server Component (datos en servidor); este componente
 * sólo gestiona el estado de la pestaña activa sincronizado con la URL
 * (?tab=…) para que recarga y navegación "atrás" preserven la pestaña.
 *
 * El contenido de cada pestaña llega como ReactNode (ya renderizado en el
 * servidor) — no se pierde el streaming/SSR de los datos.
 *
 * La cabecera del atleta (`header`) va en la MISMA línea que las pestañas y
 * sus acciones (`actions`): una fila en vez de tres, para que la ficha quepa
 * en una pantalla de portátil.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

interface AthleteDetailTabsProps {
  /** Identidad del atleta (avatar, nombre, datos de una línea). */
  header: React.ReactNode;
  /** Acciones a la derecha de las pestañas (enlaces a otras subrutas). */
  actions?: React.ReactNode;
  overviewContent: React.ReactNode;
  zonesContent: React.ReactNode;
  periodizationContent: React.ReactNode;
}

export function AthleteDetailTabs({
  header,
  actions,
  overviewContent,
  zonesContent,
  periodizationContent,
}: AthleteDetailTabsProps) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const VALID_TABS = ["overview", "zones", "periodization"] as const;
  type TabValue = (typeof VALID_TABS)[number];

  const rawTab = searchParams.get("tab") ?? "overview";
  const activeTab: TabValue = (VALID_TABS as readonly string[]).includes(rawTab)
    ? (rawTab as TabValue)
    : "overview";

  function handleTabChange(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">{header}</div>
        <div className="flex flex-wrap items-center gap-2">
          <TabsList>
            <TabsTrigger value="overview">Resumen</TabsTrigger>
            <TabsTrigger value="zones">Zonas</TabsTrigger>
            <TabsTrigger value="periodization">Periodizaciones</TabsTrigger>
            {/* TODO Fase 6: Próximas sesiones — oculto hasta implementar */}
          </TabsList>
          {actions}
        </div>
      </div>

      <TabsContent value="overview" className="pt-2">
        {overviewContent}
      </TabsContent>

      <TabsContent value="zones" className="pt-2">
        {zonesContent}
      </TabsContent>

      <TabsContent value="periodization" className="pt-2">
        {periodizationContent}
      </TabsContent>
    </Tabs>
  );
}
