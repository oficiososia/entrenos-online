"use client";

/**
 * tecnica-del-grupo-card.tsx — «Técnica de natación» del GRUPO, en su pestaña
 * Grupo, POR MESOCICLO (decisión del entrenador, 18-oct-2026): arriba,
 * «Temporada» (lo de siempre: `athlete_groups.tecnica_natacion`, con la
 * piscina) y un chip por mesociclo del plan del grupo (`SelectorDeMesociclo`).
 * Un mesociclo sin la suya enseña la de la temporada; tocar un chip en él
 * guarda al momento una copia con el cambio solo en ese mesociclo
 * (`mesocycles.tecnica_natacion`; la nota, al salir de ella o al cambiar de
 * chip de mesociclo: no se pierde nada sin guardar); con la suya, «Usar la de la temporada» la
 * quita. La de cada atleta (su ficha) no cambia: es su adaptación individual.
 *
 * El editor es el MISMO del atleta (`TecnicaNatacionCard`); aquí solo se elige
 * dónde guarda. El modelo, en `lib/grupos/por-mesociclo.ts`.
 *
 * La monta `PestanaGrupo` (components/grupos/grupo-ficha.tsx).
 */

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { TecnicaNatacionCard, type TecnicaNatacionCardProps } from "@/components/athletes/tecnica-natacion-card";
import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { tecnicaQueRige, type MesocicloDelGrupo } from "@/lib/grupos/por-mesociclo";
import { guardarTecnicaDelMesocicloAction, usarLaTecnicaDeLaTemporadaAction } from "@/app/(app)/athletes/grupos-actions";
import { SelectorDeMesociclo, type Seleccion } from "./selector-de-mesociclo";

export function TecnicaDelGrupoCard({
  grupoId,
  planId,
  inicial,
  pendiente = false,
  errorDeLectura = false,
  piscina = null,
  mesociclos = [],
  mesosNoLeidos = false,
}: {
  grupoId: string;
  /** El plan del grupo (`null` = sin plan: solo la de la temporada). */
  planId: string | null;
  inicial: TecnicaNatacion | null;
  pendiente?: boolean;
  errorDeLectura?: boolean;
  piscina?: TecnicaNatacionCardProps["piscina"];
  mesociclos?: MesocicloDelGrupo[];
  mesosNoLeidos?: boolean;
}) {
  const [base, setBase] = React.useState<TecnicaNatacion | null>(inicial);
  const [mesos, setMesos] = React.useState<MesocicloDelGrupo[]>(mesociclos);
  const [seleccion, setSeleccion] = React.useState<Seleccion>("temporada");
  // Al volver a heredar, el editor se rehace con lo que rige.
  const [vuelta, setVuelta] = React.useState(0);
  const [quitando, setQuitando] = React.useState(false);

  const meso = seleccion === "temporada" ? null : (mesos.find((m) => m.id === seleccion) ?? null);
  const destino = { tipo: "grupo" as const, id: grupoId };

  function cambiarMeso(id: string, tecnica: MesocicloDelGrupo["tecnica"]) {
    setMesos((cur) => cur.map((m) => (m.id === id ? { ...m, tecnica } : m)));
  }

  async function usarLaDeLaTemporada(m: MesocicloDelGrupo) {
    if (!planId) return;
    setQuitando(true);
    const r = await usarLaTecnicaDeLaTemporadaAction({ grupoId, planId, mesocicloId: m.id });
    setQuitando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    cambiarMeso(m.id, null);
    setVuelta((v) => v + 1);
  }

  return (
    <div className="flex flex-col gap-3">
      {planId && mesos.length > 0 ? (
        <SelectorDeMesociclo
          etiqueta="Técnica de"
          mesos={mesos}
          valor={seleccion}
          onCambiar={setSeleccion}
          propio={(m) => m.tecnica != null}
        />
      ) : null}
      {mesosNoLeidos ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudieron leer los mesociclos.
        </p>
      ) : null}
      {meso && planId ? (
        <>
          {meso.tecnica ? (
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 self-start"
              disabled={quitando}
              onClick={() => usarLaDeLaTemporada(meso)}
            >
              Usar la de la temporada
            </Button>
          ) : null}
          <TecnicaNatacionCard
            key={`${meso.id}:${vuelta}`}
            destino={destino}
            inicial={tecnicaQueRige(base, meso).tecnica}
            pendiente={pendiente}
            errorDeLectura={errorDeLectura}
            alGuardar={(entrada) => guardarTecnicaDelMesocicloAction({ grupoId, planId, mesocicloId: meso.id }, entrada)}
            onGuardada={(t) => cambiarMeso(meso.id, { valor: t })}
          />
        </>
      ) : (
        <TecnicaNatacionCard
          key={`temporada:${vuelta}`}
          destino={destino}
          inicial={base}
          pendiente={pendiente}
          errorDeLectura={errorDeLectura}
          piscina={piscina}
          onGuardada={setBase}
        />
      )}
    </div>
  );
}
