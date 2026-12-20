"use client";

/**
 * grupo-pestanas.tsx — Las PESTAÑAS de la ficha del grupo
 * (`app/(app)/athletes/grupos/[id]/page.tsx`): Grupo · Carreras · Temporada,
 * elegidas por el entrenador el 15-oct-2026 («que el grupo tenga pestañas para
 * trabajar más cómodo»), y Comunidad (la sección social, 1-nov-2026). El
 * mismo control que la ficha del atleta (`components/ui/tabs`, como
 * `athlete-detail-tabs.tsx`).
 *
 * La pestaña va en la URL (`?tab=`) para poder volver a ella. El contenido de
 * todas llega ya pintado del servidor (Comunidad, en streaming) y se quedan MONTADAS
 * (`keepMounted`): cambiar de pestaña no pierde el borrador del mapa ni la
 * semana abierta, y no vuelve al servidor (la URL cambia con
 * `history.replaceState`, que Next sincroniza con `useSearchParams`).
 */

import * as React from "react";
import { useSearchParams } from "next/navigation";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { esPestanaDelGrupo, type PestanaDelGrupo } from "@/lib/grupos/pestanas";

export function GrupoPestanas({
  porDefecto,
  cabecera,
  grupo,
  carreras,
  temporada,
  comunidad,
}: {
  /** La pestaña sin `?tab=` (Temporada si se llega a aplicar un alta o a un plan). */
  porDefecto: PestanaDelGrupo;
  cabecera: React.ReactNode;
  grupo: React.ReactNode;
  carreras: React.ReactNode;
  temporada: React.ReactNode;
  comunidad: React.ReactNode;
}) {
  const searchParams = useSearchParams();
  const crudo = searchParams.get("tab");
  const activa: PestanaDelGrupo = esPestanaDelGrupo(crudo) ? crudo : porDefecto;

  function cambiar(valor: unknown) {
    if (!esPestanaDelGrupo(valor)) return;
    const p = new URLSearchParams(searchParams.toString());
    p.set("tab", valor);
    window.history.replaceState(null, "", `?${p.toString()}`);
  }

  return (
    <Tabs value={activa} onValueChange={cambiar} className="w-full min-w-0">
      <div className="flex flex-col gap-3">
        <div className="min-w-0">{cabecera}</div>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="grupo" data-ayuda="pestana-grupo">
            Grupo
          </TabsTrigger>
          <TabsTrigger value="carreras" data-ayuda="pestana-carreras">
            Carreras
          </TabsTrigger>
          <TabsTrigger value="temporada" data-ayuda="pestana-temporada">
            Temporada
          </TabsTrigger>
          <TabsTrigger value="comunidad">Comunidad</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="grupo" keepMounted className="min-w-0 pt-2">
        {grupo}
      </TabsContent>
      <TabsContent value="carreras" keepMounted className="min-w-0 pt-2">
        {carreras}
      </TabsContent>
      <TabsContent value="temporada" keepMounted className="min-w-0 pt-2">
        {temporada}
      </TabsContent>
      <TabsContent value="comunidad" keepMounted className="min-w-0 pt-2">
        {comunidad}
      </TabsContent>
    </Tabs>
  );
}
