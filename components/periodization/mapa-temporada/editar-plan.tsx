"use client";

/**
 * editar-plan.tsx — «Plan»: lo único de un plan que el mapa de temporada no
 * edita, en la cabecera de la temporada del atleta (`/athletes/[id]/temporada`):
 * su NOMBRE y BORRARLO entero. Fechas, bloques y semanas se cambian en el mapa.
 *
 * Vino del diálogo «Editar» de la pantalla del plan (retirada el 15-oct-2026),
 * sin sus fechas (el mapa es su único editor) ni su metodología. Borrar pide
 * una segunda pulsación. Escribe con `renombrarPlanDelAtletaAction` y
 * `borrarPlanDelAtletaAction` (app/(app)/periodization/temporada-actions.ts).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  borrarPlanDelAtletaAction,
  renombrarPlanDelAtletaAction,
} from "@/app/(app)/periodization/temporada-actions";

export function EditarPlan({ planId, athleteId, nombre }: { planId: string; athleteId: string; nombre: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [texto, setTexto] = React.useState(nombre);
  const [confirmarBorrado, setConfirmarBorrado] = React.useState(false);
  const [pendiente, startTransition] = React.useTransition();

  const puedeGuardar = !pendiente && texto.trim().length > 0 && texto.trim() !== nombre;

  function guardar() {
    if (!puedeGuardar) return;
    startTransition(async () => {
      const r = await renombrarPlanDelAtletaAction(planId, texto);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setAbierto(false);
      router.refresh();
    });
  }

  function borrar() {
    if (!confirmarBorrado) {
      setConfirmarBorrado(true);
      return;
    }
    startTransition(async () => {
      const r = await borrarPlanDelAtletaAction(planId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`«${nombre}» borrado.`);
      setAbierto(false);
      router.push(`/athletes/${athleteId}/temporada`);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => {
        if (pendiente) return;
        setAbierto(o);
        if (!o) {
          setTexto(nombre);
          setConfirmarBorrado(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" className="min-h-11">
            <Pencil aria-hidden="true" />
            Plan
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Plan</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="editar-plan-nombre">Nombre</Label>
          <Input
            id="editar-plan-nombre"
            value={texto}
            maxLength={120}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") guardar();
            }}
            className="min-h-11"
          />
        </div>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant={confirmarBorrado ? "destructive" : "ghost"}
            className="min-h-11"
            onClick={borrar}
            disabled={pendiente}
          >
            <Trash2 aria-hidden="true" />
            {confirmarBorrado ? "Borrar plan y entrenos" : "Borrar el plan"}
          </Button>
          <Button type="button" className="min-h-11" onClick={guardar} disabled={!puedeGuardar}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
