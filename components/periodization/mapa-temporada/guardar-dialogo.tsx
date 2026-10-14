"use client";

/**
 * guardar-dialogo.tsx — La VISTA PREVIA antes de escribir, en el mapa de
 * temporada. Nada se escribe hasta pulsar el botón de este diálogo:
 *   · «crear»: lo que se va a crear (bloques, fechas, casillas, descarga),
 *     calculado aquí del borrador, y `acciones.crear`;
 *   · «guardar»: lo que cambia en el plan (`acciones.vistaPrevia`, las mismas
 *     frases que luego se escriben) y `acciones.guardar`.
 * Las acciones llegan ya atadas a su dueño (`AccionesDelMapa`, fuente.ts).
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
import { textoDelPatron } from "@/lib/periodization/mapa-temporada/descargas";
import type { AccionesDelMapa } from "@/lib/periodization/mapa-temporada/fuente";

type Vista = { tipo: "cargando" } | { tipo: "error"; error: string } | { tipo: "ok"; frases: string[]; bloqueos: string[]; sinCambios: boolean };

export function GuardarDialogo({
  abierto,
  modo,
  acciones,
  planId,
  borrador,
  nombre,
  nota,
  onCerrar,
  onCreado,
  onGuardado,
}: {
  abierto: boolean;
  modo: "crear" | "guardar";
  acciones: AccionesDelMapa;
  planId: string | null;
  borrador: BorradorDelMapa;
  nombre: string;
  /** A quién llega lo guardado (la pone la página del dueño). */
  nota: string | null;
  onCerrar: () => void;
  onCreado: (planId: string, nombre: string) => void;
  onGuardado: (antes: BorradorDelMapa) => void;
}) {
  const [remota, setRemota] = React.useState<{ para: BorradorDelMapa; vista: Vista } | null>(null);
  const [escribiendo, setEscribiendo] = React.useState(false);

  React.useEffect(() => {
    if (!abierto || modo !== "guardar" || !planId) return;
    let vivo = true;
    acciones.vistaPrevia(planId, borrador).then((r) => {
      if (vivo) setRemota({ para: borrador, vista: r.ok ? { tipo: "ok", ...r.data } : { tipo: "error", error: r.error } });
    });
    return () => {
      vivo = false;
    };
  }, [abierto, modo, planId, borrador, acciones]);

  const vista: Vista = React.useMemo(() => {
    if (modo === "crear") return { tipo: "ok", frases: frasesDeCreacion(borrador, nombre), bloqueos: [], sinCambios: false };
    return remota && remota.para === borrador ? remota.vista : { tipo: "cargando" };
  }, [modo, borrador, nombre, remota]);

  async function confirmar() {
    setEscribiendo(true);
    try {
      if (modo === "crear") {
        const r = await acciones.crear({ borrador, nombre });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        if (r.data.aviso) toast.warning(r.data.aviso);
        toast.success(`Plan creado: ${r.data.semanas} semanas.`);
        onCerrar();
        onCreado(r.data.planId, nombre);
      } else if (planId) {
        const r = await acciones.guardar(planId, borrador);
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
          <DialogTitle>{modo === "crear" ? "Crear el plan" : "Guardar los cambios"}</DialogTitle>
          <DialogDescription>Vista previa: no se ha escrito nada.{nota ? ` ${nota}` : ""}</DialogDescription>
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
    frases.push(
      `${nombreDeBloque(b, i)}: ${textoDeTramo(inicioDeBloque(b, i), finDeBloque(b, i), x.semanas)}${x.horas_semana != null ? ` · ${x.horas_semana} h/sem` : ""}${
        x.patron ? ` · ${textoDelPatron(x.patron).toLowerCase()}` : ""
      }.`,
    );
    const escritas = DEPORTES_DEL_MAPA.filter((d) => estadoDeCasilla(x.tipos, d) !== "en_blanco" || notaDeCasilla(x.tipos, d));
    if (escritas.length === 0) frases.push("  Todos los deportes en blanco.");
    for (const d of escritas) {
      const nota = notaDeCasilla(x.tipos, d);
      frases.push(`  ${NOMBRE_DEL_DEPORTE[d]}: ${textoDeCasilla(x.tipos, d)}${nota ? ` («${nota}»)` : ""}.`);
    }
  });
  const aMano = Object.keys(b.semanas_a_mano ?? {}).filter((l) => l >= b.inicio && l <= finDelBorrador(b)).sort();
  for (const l of aMano) frases.push(`Semana del ${formatShortDate(l)}: ${b.semanas_a_mano![l] === "REC" ? "descarga" : "carga"}.`);
  return frases;
}
