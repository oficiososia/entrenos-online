"use client";

/**
 * calendario-de-carreras.tsx — EL CALENDARIO DE CARRERAS del entrenador
 * (/carreras): sus carreras por fechas, agrupadas por mes, cada una con quién
 * va (grupo y atletas) y su subgrupo; alta, edición, apuntar/quitar, días de
 * afinamiento y transición carrera a carrera, e importar una lista pegada.
 * Con la migración sin aplicar, todo en solo lectura (lo que hay hoy,
 * agrupado como lo agrupará la migración). Lo monta `app/(app)/carreras/page.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, FileInput, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OptionButton } from "@/components/athletes/athlete-fields";
import { claveDeCarrera } from "@/lib/carreras/importar";
import type {
  AtletaDelCalendario,
  CarreraDelCalendario,
  GrupoDelCalendario,
  ParticipacionVista,
} from "@/lib/carreras/carreras-queries";
import { borrarCarreraAction, fijarDiasDeParticipacionAction } from "@/app/(app)/carreras/actions";
import { ApuntarDialogo } from "./apuntar-dialogo";
import { CarreraDialogo } from "./carrera-dialogo";
import { DiasDeCarrera } from "./dias-de-carrera";
import { TipoDeTransicion } from "./tipo-de-transicion";
import { TEXTO_TIPO_TRANSICION } from "@/lib/carreras/ventana-de-carrera";
import { ImportarDialogo } from "./importar-dialogo";
import { TarjetaDeCarrera } from "./tarjeta-de-carrera";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function CalendarioDeCarreras({
  carreras,
  atletas,
  grupos,
  soloLectura,
  hoy,
}: {
  carreras: CarreraDelCalendario[];
  atletas: AtletaDelCalendario[];
  grupos: GrupoDelCalendario[];
  soloLectura: boolean;
  hoy: string;
}) {
  const [verPasadas, setVerPasadas] = React.useState(false);
  const [alta, setAlta] = React.useState(false);
  const [importar, setImportar] = React.useState(false);
  const [editando, setEditando] = React.useState<CarreraDelCalendario | null>(null);
  const [apuntando, setApuntando] = React.useState<CarreraDelCalendario | null>(null);
  const [borrando, setBorrando] = React.useState<CarreraDelCalendario | null>(null);
  const [dias, setDias] = React.useState<{ carrera: CarreraDelCalendario; participacion: ParticipacionVista; nombre: string } | null>(null);

  const atletasPorId = React.useMemo(() => new Map(atletas.map((a) => [a.id, a] as const)), [atletas]);
  const gruposPorId = React.useMemo(() => new Map(grupos.map((g) => [g.id, g] as const)), [grupos]);
  const existentes = React.useMemo(() => new Set(carreras.map((c) => claveDeCarrera(c.nombre, c.fecha))), [carreras]);

  const pasadas = carreras.filter((c) => (c.fecha_fin ?? c.fecha) < hoy);
  const visibles = verPasadas ? carreras : carreras.filter((c) => (c.fecha_fin ?? c.fecha) >= hoy);
  const porMes = new Map<string, CarreraDelCalendario[]>();
  for (const c of visibles) {
    const k = c.fecha.slice(0, 7);
    porMes.set(k, [...(porMes.get(k) ?? []), c]);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Qué carreras ver" className="flex gap-1.5">
          <OptionButton selected={!verPasadas} onClick={() => setVerPasadas(false)}>
            Próximas
          </OptionButton>
          <OptionButton selected={verPasadas} onClick={() => setVerPasadas(true)}>
            Todas ({carreras.length}{pasadas.length > 0 ? `, ${pasadas.length} pasadas` : ""})
          </OptionButton>
        </div>
        {soloLectura ? null : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setImportar(true)} className="pointer-coarse:min-h-11">
              <FileInput aria-hidden="true" />
              Importar lista
            </Button>
            <Button onClick={() => setAlta(true)} className="pointer-coarse:min-h-11">
              <CalendarPlus aria-hidden="true" />
              Nueva carrera
            </Button>
          </div>
        )}
      </div>

      {visibles.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-10 text-center">
          <p className="text-sm font-medium">
            {carreras.length === 0 ? "Tu calendario de carreras está vacío." : "No hay carreras próximas."}
          </p>
          <p className="max-w-md text-xs text-muted-foreground">
            Da de alta las carreras de la temporada (o pega la lista del calendario) y apunta a quién va: los que
            comparten una carrera forman su subgrupo.
          </p>
        </div>
      ) : (
        [...porMes].map(([mes, lista]) => {
          const [y, m] = mes.split("-").map(Number);
          return (
            <section key={mes} aria-label={`${MESES[m - 1]} ${y}`} className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {MESES[m - 1]} {y}
              </h2>
              {lista.map((c) => (
                <TarjetaDeCarrera
                  key={c.id}
                  carrera={c}
                  atletas={atletasPorId}
                  grupos={gruposPorId}
                  soloLectura={soloLectura}
                  hoy={hoy}
                  onEditar={() => setEditando(c)}
                  onApuntar={() => setApuntando(c)}
                  onBorrar={() => setBorrando(c)}
                  onDiasDe={(participacion, nombre) => setDias({ carrera: c, participacion, nombre })}
                />
              ))}
            </section>
          );
        })
      )}

      {soloLectura ? null : (
        <>
          <CarreraDialogo abierto={alta} onCerrar={() => setAlta(false)} />
          <CarreraDialogo
            abierto={editando != null}
            onCerrar={() => setEditando(null)}
            carrera={editando}
            participantes={(editando?.subgrupo.van.length ?? 0) + (editando?.subgrupo.grupos.length ?? 0)}
          />
          <ApuntarDialogo carrera={apuntando} onCerrar={() => setApuntando(null)} atletas={atletas} grupos={grupos} />
          <ImportarDialogo abierto={importar} onCerrar={() => setImportar(false)} grupos={grupos} existentes={existentes} />
          <BorrarDialogo carrera={borrando} onCerrar={() => setBorrando(null)} />
          <DiasDeParticipanteDialogo estado={dias} onCerrar={() => setDias(null)} />
        </>
      )}
    </div>
  );
}

function BorrarDialogo({ carrera, onCerrar }: { carrera: CarreraDelCalendario | null; onCerrar: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const n = carrera ? carrera.participaciones.filter((p) => p.participa !== false).length : 0;
  const conPlan = carrera ? carrera.participaciones.filter((p) => p.periodization_id).length : 0;
  return (
    <Dialog open={carrera != null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>¿Borrar «{carrera?.nombre}»?</DialogTitle>
          <DialogDescription>
            {n === 0
              ? "No va nadie: sale de tu calendario."
              : `Sale de tu calendario y de las carreras de los ${n} participantes apuntados (grupos y atletas).`}
            {conPlan > 0 ? ` Es la carrera de ${conPlan} ${conPlan === 1 ? "plan" : "planes"}: esos planes se quedan sin carrera vinculada.` : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={isPending}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                if (!carrera) return;
                const r = await borrarCarreraAction(carrera.id);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success(`«${carrera.nombre}» borrada del calendario`);
                onCerrar();
                router.refresh();
              })
            }
          >
            {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Borrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Los días de UN participante que va con otra intención (manda sobre los de la carrera). */
function DiasDeParticipanteDialogo({
  estado,
  onCerrar,
}: {
  estado: { carrera: CarreraDelCalendario; participacion: ParticipacionVista; nombre: string } | null;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  if (!estado) return null;
  const { carrera, participacion: p, nombre } = estado;
  const deLaCarreraAf = carrera.dias_afinamiento ?? carrera.porDefecto.afinamiento;
  const deLaCarreraTr = carrera.dias_transicion ?? carrera.porDefecto.transicion;
  const deLaCarreraTipo = carrera.tipo_transicion ?? "volumen";
  const fijar = (campo: "dias_afinamiento" | "dias_transicion" | "tipo_transicion", d: number | string | null) =>
    startTransition(async () => {
      const r = await fijarDiasDeParticipacionAction(p.id, { [campo]: d });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      router.refresh();
      onCerrar();
    });
  return (
    <Dialog open onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Días de {nombre}</DialogTitle>
          <DialogDescription>
            Solo para {nombre} en «{carrera.nombre}» (va con otra intención). Los demás siguen con los de la carrera.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <DiasDeCarrera
            etiqueta="Afinamiento antes"
            valor={p.dias_afinamiento ?? deLaCarreraAf}
            porDefecto={deLaCarreraAf}
            fijado={p.dias_afinamiento != null}
            max={42}
            disabled={isPending}
            textoDefecto="Los de la carrera"
            onCambiar={(d) => fijar("dias_afinamiento", d)}
          />
          <DiasDeCarrera
            etiqueta="Transición después"
            valor={p.dias_transicion ?? deLaCarreraTr}
            porDefecto={deLaCarreraTr}
            fijado={p.dias_transicion != null}
            max={60}
            disabled={isPending}
            textoDefecto="Los de la carrera"
            onCambiar={(d) => fijar("dias_transicion", d)}
          />
          <TipoDeTransicion
            valor={p.tipo_transicion ?? deLaCarreraTipo}
            fijado={p.tipo_transicion != null}
            disabled={isPending}
            textoDefecto={`Lo de la carrera: ${TEXTO_TIPO_TRANSICION[deLaCarreraTipo].toLowerCase()}`}
            onCambiar={(t) => fijar("tipo_transicion", t)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={isPending}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
