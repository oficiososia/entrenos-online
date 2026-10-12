"use client";

/**
 * CompletarSemanaButton — «Completar semana» en la cabecera de una semana que
 * ya tiene entrenos: la máquina pone el resto SOLO en los días libres, sin
 * tocar lo que hay (completarSemana, foto-actions.ts). En una semana VACÍA es
 * «Rellenar»: la misma pasada, que con todos los días libres pone la semana
 * que pide la Foto. Vive en la cabecera de cada semana de la vista de semanas.
 */

import * as React from "react";
import { Loader2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { completarSemana } from "@/app/(app)/periodization/[id]/foto-actions";
import { toastConDeshacer } from "./toast-con-deshacer";

export function CompletarSemanaButton({
  periodizationId,
  microcycleId,
  etiqueta = "Completar semana",
}: {
  periodizationId: string;
  microcycleId: string;
  /** «Completar» en una semana empezada, «Rellenar» en una vacía: es la misma pasada. */
  etiqueta?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  function handleClick() {
    startTransition(async () => {
      const r = await completarSemana({ periodizationId, microcycleId });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const n = r.assignmentsCreated ?? 0;
      const f = r.strengthAssignmentsCreated ?? 0;
      toastConDeshacer(
        n + f === 0
          ? "No había huecos que completar: esta semana ya cubre lo que pide la Foto, o no quedan días libres."
          : `He puesto ${n + f} entreno${n + f === 1 ? "" : "s"} en los días libres. Lo tuyo no se ha tocado.`,
        r.loteId,
        () => router.refresh(),
      );
      router.refresh();
    });
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="h-6 gap-1 px-1.5 text-xs"
      onClick={handleClick}
      disabled={pending}
      title="Rellena solo los días libres de esta semana, sin tocar lo que ya hay"
    >
      {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Wand2 className="size-3" aria-hidden />}
      {etiqueta}
    </Button>
  );
}
