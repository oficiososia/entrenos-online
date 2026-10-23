"use client";

/**
 * borrar-temporada.tsx — «Borrar temporada», en la cabecera de la temporada
 * del atleta (`/athletes/[id]/temporada`): borra el contenedor de la temporada
 * abierta con sus bloques, semanas y entrenos. Lo único del contenedor que el
 * mapa no hace; su nombre ya no se edita (23-oct-2026, la temporada continua:
 * el plan es invisible). Pide una segunda pulsación.
 *
 * Al volver a la temporada sin contenedor, el mapa crea solo las semanas del
 * mes (`asegurarSemanas`). Escribe con `borrarPlanDelAtletaAction`
 * (app/(app)/periodization/temporada-actions.ts).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { borrarPlanDelAtletaAction } from "@/app/(app)/periodization/temporada-actions";

export function BorrarTemporada({ planId, athleteId }: { planId: string; athleteId: string }) {
  const router = useRouter();
  const [confirmar, setConfirmar] = React.useState(false);
  const [pendiente, startTransition] = React.useTransition();

  function borrar() {
    if (!confirmar) {
      setConfirmar(true);
      return;
    }
    startTransition(async () => {
      const r = await borrarPlanDelAtletaAction(planId);
      if (!r.ok) {
        toast.error(r.error);
        setConfirmar(false);
        return;
      }
      toast.success("Temporada borrada.");
      router.push(`/athletes/${athleteId}/temporada`);
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant={confirmar ? "destructive" : "ghost"}
      className="min-h-11"
      onClick={borrar}
      onBlur={() => {
        if (!pendiente) setConfirmar(false);
      }}
      disabled={pendiente}
    >
      <Trash2 aria-hidden="true" />
      {confirmar ? "Borrar temporada y entrenos" : "Borrar temporada"}
    </Button>
  );
}
