"use client";

/**
 * CONFIRMAR EL GASTO DE LA IA (juicio 29-nov #4): una versión nueva con IA
 * cuesta dinero y no se lanza de un toque. El diálogo de la app
 * (`AlertDialog`), no el `confirm()` del sistema, que en el iPad estorba. Lo
 * usan «Regenerar» y «Reintentar» (`revision.tsx`) y «Nueva versión» de lo
 * entregado (`lanzar.tsx`, con `?desde=`).
 */

import * as React from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** Lo que cuesta, más o menos, una versión nueva con IA (la prosa; las cifras son gratis). */
export const COSTE_DE_REGENERAR = "~0,06 $";

export function ConfirmarGasto({
  rotulo,
  titulo,
  disabled,
  principal = false,
  className,
  confirmar,
}: {
  /** El botón (y lo que se pregunta: «¿Regenerar?»). */
  rotulo: string;
  titulo: string;
  disabled: boolean;
  /** El botón principal de la pantalla (relleno); si no, contorno. */
  principal?: boolean;
  className?: string;
  confirmar: () => void;
}) {
  const [abierto, setAbierto] = React.useState(false);
  return (
    <>
      <Button variant={principal ? "default" : "outline"} size="lg" className={className ?? "min-h-11"} disabled={disabled} onClick={() => setAbierto(true)}>
        {rotulo}
      </Button>
      <AlertDialog open={abierto} onOpenChange={setAbierto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{titulo}</AlertDialogTitle>
            <AlertDialogDescription>Generar una versión nueva con IA ({COSTE_DE_REGENERAR}).</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel size="lg" className="min-h-11">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              size="lg"
              className="min-h-11"
              onClick={() => {
                setAbierto(false);
                confirmar();
              }}
            >
              Generar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
