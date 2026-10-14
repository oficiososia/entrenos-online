"use client";

/**
 * Ajustes › En reserva: las cuatro funciones de planificación archivadas (sin
 * uso) con lo que hace cada una, dónde estaba y un interruptor para volver a
 * enseñarla allí. Catálogo y reglas en lib/ajustes/funciones-en-reserva.ts;
 * guarda con `updateFuncionEnReserva` (app/(app)/settings/actions.ts). La pinta
 * app/(app)/settings/page.tsx con el estado leído en el servidor.
 */

import * as React from "react";
import { toast } from "sonner";

import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  FUNCIONES_EN_RESERVA,
  type ClaveFuncionEnReserva,
  type EstadoFuncionesEnReserva,
} from "@/lib/ajustes/funciones-en-reserva";
import { updateFuncionEnReserva } from "@/app/(app)/settings/actions";

interface FuncionesEnReservaCardProps {
  inicial: EstadoFuncionesEnReserva;
}

export function FuncionesEnReservaCard({ inicial }: FuncionesEnReservaCardProps) {
  const [visibles, setVisibles] = React.useState<ClaveFuncionEnReserva[]>(inicial.visibles);
  const [guardando, setGuardando] = React.useState<ClaveFuncionEnReserva | null>(null);
  const [, startTransition] = React.useTransition();
  const guardable = inicial.estado === "ok";

  function cambiar(clave: ClaveFuncionEnReserva, visible: boolean) {
    const anterior = visibles;
    setVisibles(visible ? [...anterior.filter((c) => c !== clave), clave] : anterior.filter((c) => c !== clave));
    setGuardando(clave);
    startTransition(async () => {
      const res = await updateFuncionEnReserva(clave, visible);
      setGuardando(null);
      if (!res.ok) {
        setVisibles(anterior);
        toast.error(res.error);
        return;
      }
      if (res.data) setVisibles(res.data.visibles);
      const nombre = FUNCIONES_EN_RESERVA.find((f) => f.clave === clave)?.nombre ?? "La función";
      toast.success(visible ? `${nombre}: vuelve a verse donde estaba.` : `${nombre}: oculta otra vez.`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {inicial.estado === "sin_columna" ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
          Todavía no se pueden volver a mostrar: falta aplicar un cambio en la base de datos.
          Mientras tanto las cuatro siguen ocultas y su contenido está intacto.
        </p>
      ) : null}
      {inicial.estado === "error" ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
          No he podido leer tus ajustes, así que las enseño todas como ocultas. Recarga la página
          para volver a intentarlo.
        </p>
      ) : null}

      <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
        {FUNCIONES_EN_RESERVA.map((f) => {
          const id = `reserva-${f.clave}`;
          const visible = visibles.includes(f.clave);
          return (
            <li key={f.clave} className="flex items-start justify-between gap-4 px-4 py-3">
              {/* El texto es la etiqueta del interruptor (hermana, no padre:
                  envolverlo haría que un toque lo conmutara dos veces). Con el
                  dedo se acierta en cualquier punto del texto. */}
              <label
                htmlFor={id}
                className={cn(
                  "flex min-h-11 min-w-0 flex-1 flex-col gap-1",
                  guardable ? "cursor-pointer" : "cursor-not-allowed",
                )}
              >
                <span className="text-sm font-medium text-foreground">{f.nombre}</span>
                <span className="text-xs text-muted-foreground">{f.queHace}</span>
                <span className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground/80">Estaba en:</span> {f.dondeEstaba}
                </span>
              </label>
              <span className="flex min-h-11 shrink-0 items-center gap-2">
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  {visible ? "Se ve" : "Oculta"}
                </span>
                <Switch
                  id={id}
                  checked={visible}
                  disabled={!guardable || guardando === f.clave}
                  onCheckedChange={(checked) => cambiar(f.clave, checked)}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
