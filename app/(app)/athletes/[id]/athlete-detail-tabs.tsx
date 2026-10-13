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
 * La cabecera del atleta (`header`) va en la MISMA línea que las pestañas: una
 * fila en vez de tres, para que la ficha quepa en una pantalla de portátil.
 *
 * «Análisis y carga» es la cuarta pestaña del mismo control, pero su contenido
 * pesa (PMC, actividades, curvas) y vive en su propia ruta
 * `/athletes/[id]/analysis`: la pestaña NAVEGA allí, y esa página pinta esta
 * misma cabecera con la pestaña marcada (`AthleteAnalysisTabs`), de modo que
 * se lee como parte de la ficha y no como otra pantalla.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

/** Adónde lleva cada pestaña: las tres primeras son `?tab=` de la ficha. */
function hrefDePestana(athleteId: string, tab: string): string {
  return tab === "analysis"
    ? `/athletes/${athleteId}/analysis`
    : `/athletes/${athleteId}?tab=${tab}`;
}

/** Cabecera + pestañas en una fila. Va DENTRO de un `<Tabs>`. */
function AthleteTabsBar({ header }: { header: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">{header}</div>
      <TabsList>
        <TabsTrigger value="overview">Resumen</TabsTrigger>
        <TabsTrigger value="zones">Zonas</TabsTrigger>
        <TabsTrigger value="periodization">Periodizaciones</TabsTrigger>
        <TabsTrigger value="analysis">Análisis y carga</TabsTrigger>
        {/* TODO Fase 6: Próximas sesiones — oculto hasta implementar */}
      </TabsList>
    </div>
  );
}

interface AthleteDetailTabsProps {
  athleteId: string;
  /** Identidad del atleta (avatar, nombre, datos de una línea). */
  header: React.ReactNode;
  overviewContent: React.ReactNode;
  zonesContent: React.ReactNode;
  periodizationContent: React.ReactNode;
}

export function AthleteDetailTabs({
  athleteId,
  header,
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
    if (value === "analysis") {
      router.push(hrefDePestana(athleteId, value));
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
      <AthleteTabsBar header={header} />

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

/**
 * La misma cabecera y las mismas pestañas para la página de análisis
 * (`/athletes/[id]/analysis`), con «Análisis y carga» marcada. Las otras tres
 * llevan de vuelta a la ficha, a su pestaña.
 */
export function AthleteAnalysisTabs({
  athleteId,
  header,
}: {
  athleteId: string;
  header: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <Tabs
      value="analysis"
      onValueChange={(value) => {
        if (value !== "analysis") router.push(hrefDePestana(athleteId, value));
      }}
      className="w-full"
    >
      <AthleteTabsBar header={header} />
    </Tabs>
  );
}
