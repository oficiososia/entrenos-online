"use client";

/**
 * «TU ENLACE PÚBLICO» Y SU INTERRUPTOR «Generar y entregar al recibir»
 * (migración 52; decisión del dueño, 2-dic): en Competiciones, encima de la
 * bandeja. Encendido, la petición pública de un adulto se genera con la IA y le
 * llega a su enlace personal SIN que él la revise (con el tope diario); la
 * revisa después, en «Por revisar» («Entregado automáticamente · sin
 * revisar»). Apagado por defecto. Lo cambia `cambiarEntregaAlRecibirAction`
 * (la base solo deja el suyo). Denso: el enlace, el interruptor y «hoy N/tope».
 */
import * as React from "react";
import { toast } from "sonner";

import { cambiarEntregaAlRecibirAction } from "@/app/(app)/competiciones/actions";
import { NexoLogo } from "@/components/brand/nexo-logo";
import { Switch } from "@/components/ui/switch";
import type { EntregaAlRecibir } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import { cn } from "@/lib/utils";

export function EntregaAlRecibirDelEntrenador({ enlace, encendido, inicial }: { enlace: string; encendido: boolean; inicial: EntregaAlRecibir }) {
  const [estado, setEstado] = React.useState(inicial);
  const [pendiente, startTransition] = React.useTransition();
  const id = React.useId();
  const lleno = estado.hoy >= estado.tope;
  const cambiar = (activar: boolean) =>
    startTransition(async () => {
      const r = await cambiarEntregaAlRecibirAction(activar);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setEstado(r.datos);
    });
  return (
    <section aria-label="Tu enlace público" className="flex flex-col gap-2 rounded-lg border border-border px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        <NexoLogo size={16} tone="auto" />
        <span className="shrink-0 text-muted-foreground">Tu enlace público</span>
        <span className={cn("min-w-0 truncate font-mono text-xs", !encendido && "text-muted-foreground line-through")} title={enlace}>
          {enlace}
        </span>
        {!encendido ? <span className="shrink-0 text-xs text-muted-foreground">apagado</span> : null}
      </div>
      <div className="flex items-center gap-3 sm:ml-auto">
        <Switch
          id={id}
          checked={estado.activo}
          disabled={pendiente}
          onCheckedChange={(v) => cambiar(v === true)}
          aria-describedby={`${id}-hoy`}
        />
        <label htmlFor={id} className="text-sm font-medium leading-snug">
          Entregar el plan nada más recibir la petición, sin revisarlo yo
        </label>
        <span id={`${id}-hoy`} className={cn("shrink-0 font-mono text-xs tabular-nums", lleno ? "font-semibold text-destructive" : "text-muted-foreground")} title="Generados solos hoy / tope del día">
          hoy {estado.hoy}/{estado.tope}
        </span>
      </div>
    </section>
  );
}
