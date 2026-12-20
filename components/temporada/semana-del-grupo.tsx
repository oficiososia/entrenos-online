"use client";

/**
 * semana-del-grupo.tsx — LA SEMANA ABIERTA de la Temporada de un grupo: la
 * semana del grupo de siempre (`SemanasDelGrupo`, con sus sesiones, su «＋»
 * y su «Duplicar semana»), pero SOLO la abierta en el mapa, y «Rellenar la
 * semana» con la semana tipo del bloque (`PonerLaSemana`, que ya sabe
 * escribir en un plan de grupo). El «＋» abre el panel del grupo de siempre
 * (`PanelHuecoDelGrupo`).
 *
 * «Ver como…» y «Por revisar» llegan en la fase 3 (docs/periodizacion-plan.md).
 * Lo monta `app/(app)/temporada/grupo/[id]/page.tsx`.
 */

import * as React from "react";

import type { PlanDelGrupoLeido } from "@/lib/grupos/plan-del-grupo-queries";
import { rotuloDeLaSemana, textoDeHorasLargo } from "@/lib/temporada/mapa";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SemanasDelGrupo, type HuecoAbiertoDelGrupo } from "@/components/grupos/plan-del-grupo/semanas-del-grupo";
import { PanelHuecoDelGrupo } from "@/components/grupos/plan-del-grupo/panel-hueco-grupo";
import { PonerLaSemana } from "@/components/periodization/mapa-temporada/poner-la-semana";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

export function SemanaDelGrupo({
  grupoId,
  plan,
  lunes,
  numero,
  bloque,
  horasPrevistas,
}: {
  grupoId: string;
  plan: Activo;
  lunes: string;
  numero: number | null;
  bloque: { id: string; nombre: string; etiqueta: string } | null;
  /** Las horas que el mapa prevé para esta semana. */
  horasPrevistas: number | null;
}) {
  const [hueco, setHueco] = React.useState<HuecoAbiertoDelGrupo | null>(null);
  const semana = plan.semanas.find((s) => s.weekStart === lunes) ?? null;

  return (
    <section aria-label="Semana abierta" className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-base font-semibold">{rotuloDeLaSemana(lunes, numero)}</h2>
        {bloque ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{bloque.etiqueta}</span> : null}
        {horasPrevistas != null ? (
          <span className="text-sm text-muted-foreground">{textoDeHorasLargo(horasPrevistas)} previstas</span>
        ) : null}
        {semana && bloque ? (
          <div className="ml-auto">
            <Dialog>
              <DialogTrigger render={<Button className="min-h-11">Rellenar la semana</Button>} />
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Rellenar la semana</DialogTitle>
                  <DialogDescription>Elige de dónde sale. Antes de escribir verás lo que va a quedar.</DialogDescription>
                </DialogHeader>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm">
                    <span className="font-medium">Semana tipo</span>
                    <span className="block text-muted-foreground">La del bloque {bloque.nombre}</span>
                  </span>
                  <PonerLaSemana planId={plan.plan.id} mesocicloId={bloque.id} titulo={bloque.nombre} semanaInicialId={semana.id} etiqueta="Usar" />
                </div>
              </DialogContent>
            </Dialog>
          </div>
        ) : null}
      </div>
      {semana ? (
        <SemanasDelGrupo
          grupoId={grupoId}
          plan={plan}
          lunes={[lunes]}
          verComo={null}
          onAbrirHueco={setHueco}
          huecoAbierto={hueco}
          horasDe={() => horasPrevistas}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Esta semana aún no existe en la temporada.</p>
      )}
      <PanelHuecoDelGrupo hueco={hueco} onClose={() => setHueco(null)} grupoId={grupoId} planId={hueco?.planId ?? plan.plan.id} />
    </section>
  );
}
