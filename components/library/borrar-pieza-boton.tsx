"use client";

/**
 * borrar-pieza-boton.tsx — «Borrar» en la ficha de una pieza o sesión PROPIA
 * (`/library/piezas/[sessionId]`), con confirmación. Solo lo monta la página
 * cuando la pieza es suya: lo compartido no se borra nunca. La action
 * (`borrarPieza`) vuelve a comprobarlo y rechaza si algo la usa
 * (`lib/library/piece-delete-core.ts`); aquí solo se enseña su respuesta.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { borrarPieza } from "@/app/(app)/library/piece-actions";

export function BorrarPiezaBoton({
  sessionId,
  nombre,
  volverA,
  usedByCount,
}: {
  sessionId: string;
  nombre: string;
  /** Adónde se vuelve tras borrar (la pestaña de la que venía). */
  volverA: string;
  /** Cuántos bloques la usan: si hay alguno, se dice y no se ofrece borrar. */
  usedByCount: number;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [pendiente, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  function borrar() {
    setError(null);
    startTransition(async () => {
      const r = await borrarPieza(sessionId);
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success(`Borrada: ${r.nombre}`);
      setAbierto(false);
      router.push(volverA);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="pointer-coarse:min-h-11 text-destructive"
        onClick={() => {
          setError(null);
          setAbierto(true);
        }}
        data-ayuda="pieza-borrar"
      >
        <Trash2 aria-hidden="true" />
        Borrar
      </Button>
      <Dialog open={abierto} onOpenChange={(o) => (!pendiente ? setAbierto(o) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Borrar «{nombre}»?</DialogTitle>
            <DialogDescription>
              {usedByCount > 0
                ? `La usan ${usedByCount} ${usedByCount === 1 ? "bloque" : "bloques"}: no se puede borrar hasta que la quites de ahí.`
                : "Se borra con todas sus series. No se puede deshacer."}
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setAbierto(false)} disabled={pendiente}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="pointer-coarse:min-h-11"
              onClick={borrar}
              disabled={pendiente || usedByCount > 0}
            >
              {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              Borrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
