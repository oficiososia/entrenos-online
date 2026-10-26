"use client";

/**
 * guardar-dialogo.tsx — La VISTA PREVIA antes de escribir, en el mapa de
 * temporada. Nada se escribe hasta pulsar el botón de este diálogo:
 *   · «crear»: lo que se va a crear (bloques, fechas, casillas, descarga),
 *     calculado aquí del borrador, con lo que lo impediría si el dueño lo
 *     comprueba (`acciones.vistaPreviaDeCreacion`), y `acciones.crear`;
 *   · «guardar»: lo que cambia en el plan (`acciones.vistaPrevia`, las mismas
 *     frases que luego se escriben) y `acciones.guardar`. Si el plan de un
 *     atleta viene del de su grupo, guardar pide marcar que lo confirma.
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
import { textoDeSemanaAMano, textoDelPatron } from "@/lib/periodization/mapa-temporada/descargas";
import type { AccionesDelMapa } from "@/lib/periodization/mapa-temporada/fuente";

const SIN_CONEXION = "No se pudo comparar con lo guardado. Vuelve a intentarlo.";
const SIN_COMPROBAR = "No se pudo comprobar si se puede crear. Vuelve a intentarlo.";

type Vista =
  | { tipo: "cargando" }
  | { tipo: "error"; error: string }
  | { tipo: "ok"; frases: string[]; bloqueos: string[]; sinCambios: boolean; confirmarVinculo?: boolean };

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
  const [confirmado, setConfirmado] = React.useState(false);

  const comprobarCreacion = acciones.vistaPreviaDeCreacion;
  React.useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    if (modo === "guardar" && planId) {
      acciones
        .vistaPrevia(planId, borrador)
        .then((r) => {
          if (vivo) setRemota({ para: borrador, vista: r.ok ? { tipo: "ok", ...r.data } : { tipo: "error", error: r.error } });
        })
        .catch(() => {
          if (vivo) setRemota({ para: borrador, vista: { tipo: "error", error: SIN_CONEXION } });
        });
    } else if (modo === "crear" && comprobarCreacion) {
      comprobarCreacion(borrador)
        .then((r) => {
          if (vivo) {
            setRemota({
              para: borrador,
              vista: r.ok ? { tipo: "ok", frases: [], bloqueos: r.data.bloqueos, sinCambios: false } : { tipo: "error", error: r.error },
            });
          }
        })
        .catch(() => {
          if (vivo) setRemota({ para: borrador, vista: { tipo: "error", error: SIN_COMPROBAR } });
        });
    }
    return () => {
      vivo = false;
    };
  }, [abierto, modo, planId, borrador, acciones, comprobarCreacion]);

  const vista: Vista = React.useMemo(() => {
    const deServidor = remota && remota.para === borrador ? remota.vista : ({ tipo: "cargando" } as const);
    if (modo === "crear") {
      const local = frasesDeCreacion(borrador, nombre);
      if (!comprobarCreacion) return { tipo: "ok", frases: local, bloqueos: [], sinCambios: false };
      if (deServidor.tipo === "ok") return { ...deServidor, frases: local };
      // Sin la comprobación no se crea: lo que falló va como lo que lo impide.
      if (deServidor.tipo === "error") return { tipo: "ok", frases: local, bloqueos: [deServidor.error], sinCambios: false };
      return deServidor;
    }
    return deServidor;
  }, [modo, borrador, nombre, remota, comprobarCreacion]);

  function cerrar() {
    setConfirmado(false);
    onCerrar();
  }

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
        cerrar();
        onCreado(r.data.planId, nombre);
      } else if (planId) {
        const r = await acciones.guardar(planId, borrador, { confirmarVinculo: confirmado });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        if (r.data.aviso) toast.warning(r.data.aviso);
        toast.success("Bloques guardados.");
        cerrar();
        onGuardado(r.data.antes);
      }
    } finally {
      setEscribiendo(false);
    }
  }

  const pideConfirmar = vista.tipo === "ok" && vista.confirmarVinculo === true;
  const listo = vista.tipo === "ok" && vista.bloqueos.length === 0 && !vista.sinCambios && (!pideConfirmar || confirmado);
  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => (!o ? cerrar() : undefined)}
    >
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
              {pideConfirmar ? (
                <label className="mt-1 flex min-h-11 items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={confirmado}
                    onChange={(e) => setConfirmado(e.target.checked)}
                  />
                  Cambiar sus bloques igualmente
                </label>
              ) : null}
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={cerrar} disabled={escribiendo}>
            Seguir editando
          </Button>
          <Button className="pointer-coarse:min-h-11" onClick={confirmar} disabled={!listo || escribiendo} data-ayuda="mapa-confirmar">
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
  for (const l of aMano) frases.push(`Semana del ${formatShortDate(l)}: ${textoDeSemanaAMano(b.semanas_a_mano![l])}.`);
  const conHoras = Object.keys(b.horas_a_mano ?? {}).filter((l) => l >= b.inicio && l <= finDelBorrador(b)).sort();
  for (const l of conHoras) frases.push(`Semana del ${formatShortDate(l)}: ${String(b.horas_a_mano![l]).replace(".", ",")} h a mano.`);
  return frases;
}
