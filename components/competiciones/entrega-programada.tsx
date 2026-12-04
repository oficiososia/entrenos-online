"use client";

/**
 * (55) «SE ENTREGA A LAS HH:MM» en la barra de la revisión: la versión que
 * «Generar y entregar al recibir» dejó generada y validada sale sola a esa hora
 * (la base, `private.informe_auto_vencer`). «Detener» la deja en borrador,
 * esperando a que la apruebe él (`detenerEntregaAction`). Editarla también la
 * detiene; «Aprobar ▸» la entrega ya, revisada. La monta `revision.tsx`.
 */
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { detenerEntregaAction } from "@/app/(app)/competiciones/actions";
import { Button } from "@/components/ui/button";

import { seEntregaALas } from "./etiquetas";

export function EntregaProgramada({ informeId, entregarA }: { informeId: string; entregarA: string }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const detener = () =>
    startTransition(async () => {
      const r = await detenerEntregaAction(informeId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.datos === "ya_entregada") toast.info("Ya era la hora: está entregada.");
      router.refresh();
    });
  return (
    <span className="flex items-center gap-2" data-entrega-programada>
      <span className="text-sm font-medium tabular-nums">{seEntregaALas(entregarA)}</span>
      <Button variant="outline" size="lg" className="min-h-11" disabled={pendiente} onClick={detener}>
        {pendiente ? "Deteniendo…" : "Detener"}
      </Button>
    </span>
  );
}
