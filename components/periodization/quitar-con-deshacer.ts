"use client";

/**
 * quitar-con-deshacer.ts — «Quitar» y «Mover» una sesión del calendario con
 * «Deshacer» en el toast. Lo usan la tarjeta del día (assignment-card.tsx) y
 * el detalle (assignment-detail-sheet.tsx), para que las dos digan y hagan lo
 * mismo.
 *
 * Quitar ya no pide «¿seguro? no se puede deshacer»: SE PUEDE. La sesión se
 * guarda entera al quitarla (`quitarSesion`) y «Deshacer» la devuelve con su
 * mismo id, estado y ejercicios (`devolverSesion`). Mover se deshace moviendo
 * de vuelta al día de antes (`moveAssignment`, el mismo camino que arrastrar).
 */

import { toast } from "sonner";

import { moveAssignment } from "@/app/(app)/periodization/actions";
import { devolverSesion, quitarSesion } from "@/app/(app)/periodization/[id]/planificador-actions";
import { formatLongDate } from "@/lib/periodization/utils";

const DURACION_TOAST = 15_000;

export async function quitarConDeshacer(args: {
  assignmentId: string;
  periodizationId: string;
  refrescar: () => void;
}): Promise<boolean> {
  const r = await quitarSesion(args.assignmentId);
  if (!r.ok) {
    toast.error(r.error);
    return false;
  }
  const guardada = r.data.guardada;
  toast.success("Sesión quitada.", {
    duration: DURACION_TOAST,
    action: {
      label: "Deshacer",
      onClick: () => {
        void devolverSesion({ periodizationId: args.periodizationId, guardada }).then((d) => {
          if (!d.ok) toast.error(d.error);
          else toast.success("Sesión devuelta.");
          args.refrescar();
        });
      },
    },
  });
  args.refrescar();
  return true;
}

export async function moverConDeshacer(args: {
  assignmentId: string;
  desde: string;
  hasta: string;
  refrescar: () => void;
}): Promise<boolean> {
  if (args.desde === args.hasta) return false;
  const r = await moveAssignment(args.assignmentId, args.hasta);
  if (!r.ok) {
    toast.error(r.error);
    return false;
  }
  toast.success(`Movida al ${formatLongDate(args.hasta)}.`, {
    duration: DURACION_TOAST,
    action: {
      label: "Deshacer",
      onClick: () => {
        void moveAssignment(args.assignmentId, args.desde).then((d) => {
          if (!d.ok) toast.error(d.error);
          else toast.success(`De vuelta al ${formatLongDate(args.desde)}.`);
          args.refrescar();
        });
      },
    },
  });
  args.refrescar();
  return true;
}
