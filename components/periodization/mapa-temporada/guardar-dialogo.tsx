"use client";

/**
 * guardar-dialogo.tsx — La VISTA PREVIA antes de escribir, en el mapa de
 * temporada. Nada se escribe hasta pulsar el botón de este diálogo:
 *   · «crear»: lo que se va a crear (bloques, fechas, casillas), calculado
 *     aquí del borrador, y `crearPlanDelGrupoAction`;
 *   · «guardar»: lo que cambia en el plan del grupo (`vistaPreviaDeBloquesAction`,
 *     las mismas frases que luego se escriben) y `guardarBloquesAction`.
 * En los dos casos lo dice: los planes de los atletas no se tocan.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DEPORTES_DEL_MAPA,
  NOMBRE_DEL_DEPORTE,
  estadoDeCasilla,
  finDeBloque,
  finDelBorrador,
  inicioDeBloque,
  nombreDeBloque,
  notaDeCasilla,
  semanasTotales,
  textoDeCasilla,
  textoDeTramo,
  type BorradorDelMapa,
} from "@/lib/periodization/mapa-temporada/borrador";
import { formatShortDate } from "@/lib/periodization/utils";
import {
  crearPlanDelGrupoAction,
  guardarBloquesAction,
  vistaPreviaDeBloquesAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

type Vista = { tipo: "cargando" } | { tipo: "error"; error: string } | { tipo: "ok"; frases: string[]; bloqueos: string[]; sinCambios: boolean };

export function GuardarDialogo({
  abierto,
  modo,
  grupoId,
  planId,
  borrador,
  nombre,
  atletasDelGrupo,
  onCerrar,
  onCreado,
  onGuardado,
}: {
  abierto: boolean;
  modo: "crear" | "guardar";
  grupoId: string;
  planId: string | null;
  borrador: BorradorDelMapa;
  nombre: string;
  atletasDelGrupo: number;
  onCerrar: () => void;
  onCreado: (planId: string, nombre: string) => void;
  onGuardado: (antes: BorradorDelMapa) => void;
}) {
  const [remota, setRemota] = React.useState<{ para: BorradorDelMapa; vista: Vista } | null>(null);
  const [escribiendo, setEscribiendo] = React.useState(false);

  React.useEffect(() => {
    if (!abierto || modo !== "guardar" || !planId) return;
    let vivo = true;
    vistaPreviaDeBloquesAction(planId, borrador).then((r) => {
      if (vivo) setRemota({ para: borrador, vista: r.ok ? { tipo: "ok", ...r.data } : { tipo: "error", error: r.error } });
    });
    return () => {
      vivo = false;
    };
  }, [abierto, modo, planId, borrador]);

  const vista: Vista = React.useMemo(() => {
    if (modo === "crear") return { tipo: "ok", frases: frasesDeCreacion(borrador, nombre), bloqueos: [], sinCambios: false };
    return remota && remota.para === borrador ? remota.vista : { tipo: "cargando" };
  }, [modo, borrador, nombre, remota]);

  async function confirmar() {
    setEscribiendo(true);
    try {
      if (modo === "crear") {
        const r = await crearPlanDelGrupoAction(grupoId, { borrador, nombre });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        if (r.data.aviso) toast.warning(r.data.aviso);
        toast.success(`Plan creado: ${r.data.semanas} semanas.`);
        onCerrar();
        onCreado(r.data.planId, nombre);
      } else if (planId) {
        const r = await guardarBloquesAction(grupoId, planId, borrador);
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        if (r.data.aviso) toast.warning(r.data.aviso);
        toast.success("Bloques guardados.");
        onCerrar();
        onGuardado(r.data.antes);
      }
    } finally {
      setEscribiendo(false);
    }
  }

  const listo = vista.tipo === "ok" && vista.bloqueos.length === 0 && !vista.sinCambios;
  return (
    <Dialog open={abierto} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{modo === "crear" ? "Crear el plan del grupo" : "Guardar los cambios del plan"}</DialogTitle>
          <DialogDescription>
            Vista previa: no se ha escrito nada. {atletasDelGrupo > 0 ? `Los planes de tus ${atletasDelGrupo} atletas no se tocan: ` : ""}
            lo del grupo les llega cuando pulses «Aplicar a los atletas» en el plan del grupo, y lo que cambiaste a mano en
            ellos se respeta.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1 text-sm">
          {vista.tipo === "cargando" ? (
            <p className="flex items-center gap-2 py-6 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Comparando con lo guardado…
            </p>
          ) : vista.tipo === "error" ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              {vista.error}
            </p>
          ) : (
            <>
              {vista.bloqueos.map((b) => (
                <p key={b} role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2">
                  {b}
                </p>
              ))}
              {vista.sinCambios ? <p className="text-muted-foreground">No hay nada que guardar.</p> : null}
              <ul className="flex flex-col gap-1">
                {vista.frases.map((f, i) => (
                  <li key={`${i}-${f}`} className={f.startsWith("  ") ? "pl-4 text-muted-foreground" : ""}>
                    {f.trim()}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar} disabled={escribiendo}>
            Seguir editando
          </Button>
          <Button onClick={confirmar} disabled={!listo || escribiendo}>
            {escribiendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {modo === "crear" ? "Crear el plan" : "Guardar los cambios"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lo que se va a crear, en frases (el mismo formato que la vista previa de cambios). */
export function frasesDeCreacion(b: BorradorDelMapa, nombre: string): string[] {
  const frases = [
    `Se crea «${nombre}»: del ${formatShortDate(b.inicio)} al ${formatShortDate(finDelBorrador(b))}, ${semanasTotales(b)} semanas en ${b.bloques.length} ${b.bloques.length === 1 ? "bloque" : "bloques"}.`,
  ];
  b.bloques.forEach((x, i) => {
    frases.push(`${nombreDeBloque(b, i)}: ${textoDeTramo(inicioDeBloque(b, i), finDeBloque(b, i), x.semanas)}${x.horas_semana != null ? ` · ${x.horas_semana} h/sem` : ""}.`);
    const escritas = DEPORTES_DEL_MAPA.filter((d) => estadoDeCasilla(x.tipos, d) !== "en_blanco" || notaDeCasilla(x.tipos, d));
    if (escritas.length === 0) frases.push("  Todos los deportes en blanco.");
    for (const d of escritas) {
      const nota = notaDeCasilla(x.tipos, d);
      frases.push(`  ${NOMBRE_DEL_DEPORTE[d]}: ${textoDeCasilla(x.tipos, d)}${nota ? ` («${nota}»)` : ""}.`);
    }
  });
  frases.push("La carga y descarga de cada semana sale del ciclo del grupo, como siempre.");
  return frases;
}
