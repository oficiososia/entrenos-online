"use client";

/**
 * rellenar-la-semana.tsx — «RELLENAR LA SEMANA», UN solo panel con sus
 * orígenes (decisiones 13, 14 y 16; mockup «Rellenar»), para el grupo y para
 * el atleta. Cada origen escribe con la pieza de siempre, y cada una enseña lo
 * que va a quedar antes de escribir o deja la propuesta por aceptar:
 *   · Semana tipo → `PonerLaSemana` (resumen previo con sus peldaños), con
 *     «de dónde viene» a la vista (`origenDeLaSemanaTipo`);
 *   · Copiar otra semana → `DuplicateWeekDialog` desde la de antes, con
 *     «Progresar» (atleta; el grupo tiene su «Duplicar semana» en la cabecera);
 *   · Foto → `completarSemana` (motor de zonas: solo los días libres, sin
 *     tocar lo que hay), solo si la semana tiene objetivos de zona;
 *   · IA → `requestGenerateWeek`: deja PROPUESTAS que no tocan el calendario
 *     hasta aceptarlas en el panel de propuestas de la página.
 *
 * Los orígenes salen de `origenesDeRellenar` (lib/temporada/rellenar.ts).
 *
 * «Últimos cambios» (fase 10): en la temporada de un atleta, cada origen que
 * escribe va dentro de `ApuntarAlPulsar` (components/temporada/ultimos-cambios.tsx),
 * que apunta el cambio (instantánea + fila de la lista) al pulsar el botón
 * que escribe, antes de la escritura. Sin el historial en la base, nada cambia.
 * La Foto no: `completarSemana` lo apunta en el servidor (M5), también desde
 * la cabecera de la semana, que no pasa por aquí.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { origenesDeRellenar, type OrigenDeLaSemanaTipo } from "@/lib/temporada/rellenar";
import type { OrigenQueEscribe } from "@/lib/temporada/ultimos-cambios";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PonerLaSemana } from "@/components/periodization/mapa-temporada/poner-la-semana";
import { DuplicateWeekDialog } from "@/components/periodization/duplicate-week-dialog";
import { CompletarSemanaButton } from "@/components/periodization/completar-semana-button";
import { requestGenerateWeek } from "@/components/periodization/generate-week-button";
import { ApuntarAlPulsar } from "./ultimos-cambios";

export interface RellenarLaSemanaProps {
  dueno: "atleta" | "grupo";
  planId: string;
  microcicloId: string;
  bloque: { id: string; nombre: string } | null;
  semanaTipo: OrigenDeLaSemanaTipo;
  /** La semana de antes con sus sesiones (solo atleta), y todas las del plan. */
  copiar?: { anterior: { id: string; week_start: string; sesiones: number }; todas: Array<{ id: string; week_start: string }> } | null;
  /** Para «Últimos cambios»: «Ana · Semana 4». */
  donde?: string | null;
  /** Atleta: la semana tiene objetivos de zona y la Foto puede con ella. Sin esto, la Foto no se enseña. */
  puedeCompletar?: boolean;
}

export function RellenarLaSemana(props: RellenarLaSemanaProps) {
  const origenes = origenesDeRellenar({
    dueno: props.dueno,
    semanaTipo: props.semanaTipo,
    anteriorConSesiones: Boolean(props.copiar && props.copiar.anterior.sesiones > 0),
    puedeCompletar: props.puedeCompletar ?? false,
  });
  if (origenes.length === 0) return null;
  // La temporada de un grupo vive en sus huecos: su instantánea queda por diseñar.
  const apuntar = props.dueno === "atleta" ? { planId: props.planId, donde: props.donde ?? null } : null;
  return (
    <Dialog>
      <DialogTrigger render={<Button className="min-h-11">Rellenar la semana</Button>} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rellenar la semana</DialogTitle>
          <DialogDescription>Elige de dónde sale. Antes de escribir verás lo que va a quedar.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-3">
          {origenes.includes("semana_tipo") && props.bloque ? (
            <Origen titulo="Semana tipo" detalle={props.semanaTipo.texto} origen="semana_tipo" apuntar={apuntar}>
              <PonerLaSemana
                planId={props.planId}
                mesocicloId={props.bloque.id}
                titulo={props.bloque.nombre}
                semanaInicialId={props.microcicloId}
                etiqueta="Usar"
              />
            </Origen>
          ) : null}
          {origenes.includes("copiar") && props.copiar ? (
            <Origen titulo="Copiar otra semana" detalle="La anterior, con «Progresar» si quieres" origen="copiar" apuntar={apuntar}>
              <DuplicateWeekDialog
                sourceMicrocycleId={props.copiar.anterior.id}
                sourceWeekStart={props.copiar.anterior.week_start}
                sourceAssignmentsCount={props.copiar.anterior.sesiones}
                allMicrocycles={props.copiar.todas}
                initialTargetId={props.microcicloId}
                initialCuantas={1}
                triggerLabel="Copiar"
              />
            </Origen>
          ) : null}
          {origenes.includes("foto") ? (
            <Origen titulo="Foto" detalle="El motor de zonas pone los días libres; no toca lo que hay">
              <CompletarSemanaButton periodizationId={props.planId} microcycleId={props.microcicloId} etiqueta="Usar" />
            </Origen>
          ) : null}
          {origenes.includes("ia") ? (
            <Origen titulo="IA" detalle="Deja una propuesta; nada entra hasta que la aceptes">
              <ProponerConIa microcicloId={props.microcicloId} />
            </Origen>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function Origen({
  titulo,
  detalle,
  origen,
  apuntar,
  children,
}: {
  titulo: string;
  detalle: string;
  /** El origen que escribe y la temporada donde apuntarlo (sin ellos, no se apunta). */
  origen?: OrigenQueEscribe;
  apuntar?: { planId: string; donde: string | null } | null;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-sm">
        <span className="font-medium">{titulo}</span>
        <span className="block text-muted-foreground">{detalle}</span>
      </span>
      {origen ? (
        <ApuntarAlPulsar planId={apuntar?.planId ?? null} origen={origen} donde={apuntar?.donde ?? null}>
          {children}
        </ApuntarAlPulsar>
      ) : (
        children
      )}
    </li>
  );
}

function ProponerConIa({ microcicloId }: { microcicloId: string }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  return (
    <Button
      variant="outline"
      className="min-h-11"
      disabled={pendiente}
      onClick={() =>
        startTransition(async () => {
          const r = await requestGenerateWeek(microcicloId);
          if (!r.ok) {
            toast.error(r.error ?? "No he podido proponer la semana");
            return;
          }
          const faltan = r.fallos?.length ?? 0;
          toast.success(
            `${r.count ?? 0} sesiones propuestas${faltan > 0 ? ` · ${faltan} sin generar` : ""}. Acéptalas debajo de la semana.`,
          );
          router.refresh();
        })
      }
    >
      {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
      Proponer
    </Button>
  );
}
