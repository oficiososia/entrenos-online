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
 *     tocar lo que hay);
 *   · IA → `requestGenerateWeek`: deja PROPUESTAS que no tocan el calendario
 *     hasta aceptarlas en el panel de propuestas de la página.
 *
 * Los orígenes salen de `origenesDeRellenar` (lib/temporada/rellenar.ts).
 *
 * «Últimos cambios» (fase 10): en la temporada de un atleta, el clic en el
 * botón que ESCRIBE de cada origen (`ORIGENES_QUE_ESCRIBEN`) apunta antes el
 * cambio (`apuntarCambioDeTemporada`: instantánea + fila de la lista). Se
 * engancha en captura, antes que el `onClick` del componente que escribe, y
 * Next despacha las server actions de un cliente de una en una: la
 * instantánea termina antes de que empiece la escritura. Sin el historial en
 * la base, la acción devuelve `null` y todo va como antes.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { origenesDeRellenar, type OrigenDeLaSemanaTipo } from "@/lib/temporada/rellenar";
import { ORIGENES_QUE_ESCRIBEN, escribeElBoton, type OrigenQueEscribe } from "@/lib/temporada/ultimos-cambios";
import { apuntarCambioDeTemporada } from "@/app/(app)/temporada/ultimos-cambios-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PonerLaSemana } from "@/components/periodization/mapa-temporada/poner-la-semana";
import { DuplicateWeekDialog } from "@/components/periodization/duplicate-week-dialog";
import { CompletarSemanaButton } from "@/components/periodization/completar-semana-button";
import { requestGenerateWeek } from "@/components/periodization/generate-week-button";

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
}

export function RellenarLaSemana(props: RellenarLaSemanaProps) {
  const origenes = origenesDeRellenar({
    dueno: props.dueno,
    semanaTipo: props.semanaTipo,
    anteriorConSesiones: Boolean(props.copiar && props.copiar.anterior.sesiones > 0),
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
            <Origen titulo="Foto" detalle="El motor de zonas pone los días libres; no toca lo que hay" origen="foto" apuntar={apuntar}>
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
  // Captura: llega antes que el onClick del botón que escribe, también desde
  // su diálogo (los eventos de React suben por el árbol, no por el DOM).
  function alPulsar(e: React.MouseEvent) {
    if (!origen || !apuntar) return;
    const boton = (e.target as Element | null)?.closest?.("button");
    if (!boton || boton.disabled || !escribeElBoton(origen, boton.textContent)) return;
    const o = ORIGENES_QUE_ESCRIBEN[origen];
    void apuntarCambioDeTemporada({ planId: apuntar.planId, tipo: o.tipo, donde: apuntar.donde, detalle: o.detalle }).catch(() => undefined);
  }
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-sm">
        <span className="font-medium">{titulo}</span>
        <span className="block text-muted-foreground">{detalle}</span>
      </span>
      <div className="contents" onClickCapture={alPulsar}>
        {children}
      </div>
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
