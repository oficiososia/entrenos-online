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
 * «Temporada» y «Análisis y carga» son pestañas del mismo control que NAVEGAN
 * a su propia ruta: la temporada (`/athletes/[id]/temporada`, su mapa y su
 * calendario, sin lista de planes: la temporada es continua desde el
 * 23-oct-2026) y el análisis (`/athletes/[id]/analysis`, que pinta esta misma
 * cabecera con la pestaña marcada, `AthleteAnalysisTabs`).
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

/** Las pestañas que navegan a su propia ruta (no son `?tab=` de la ficha). */
const PESTANAS_CON_RUTA = { temporada: "temporada", analysis: "analysis" } as const;

/** Adónde lleva cada pestaña: las demás son `?tab=` de la ficha. */
export function hrefDePestana(athleteId: string, tab: string): string {
  const ruta = (PESTANAS_CON_RUTA as Record<string, string>)[tab];
  return ruta ? `/athletes/${athleteId}/${ruta}` : `/athletes/${athleteId}?tab=${tab}`;
}

/** Cabecera + pestañas en una fila. Va DENTRO de un `<Tabs>`. */
function AthleteTabsBar({ header }: { header: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1">{header}</div>
      <TabsList>
        <TabsTrigger value="overview">Resumen</TabsTrigger>
        <TabsTrigger value="zones">Zonas</TabsTrigger>
        <TabsTrigger value="carreras">Carreras</TabsTrigger>
        <TabsTrigger value="temporada">Temporada</TabsTrigger>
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
  /** Sus carreras (próximos eventos) y sus temporadas pasadas. */
  carrerasContent: React.ReactNode;
}

export function AthleteDetailTabs({
  athleteId,
  header,
  overviewContent,
  zonesContent,
  carrerasContent,
}: AthleteDetailTabsProps) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const VALID_TABS = ["overview", "zones", "carreras"] as const;
  type TabValue = (typeof VALID_TABS)[number];

  const rawTab = searchParams.get("tab") ?? "overview";
  const activeTab: TabValue = (VALID_TABS as readonly string[]).includes(rawTab)
    ? (rawTab as TabValue)
    : "overview";

  function handleTabChange(value: string) {
    if (value in PESTANAS_CON_RUTA) {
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

      <TabsContent value="carreras" className="pt-2">
        {carrerasContent}
      </TabsContent>
    </Tabs>
  );
}

/**
 * La misma cabecera y las mismas pestañas para la página de análisis
 * (`/athletes/[id]/analysis`), con «Análisis y carga» marcada. Las demás
 * llevan de vuelta a la ficha, a su pestaña (o a la temporada).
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
