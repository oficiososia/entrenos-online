"use client";

/**
 * mas-del-plan.tsx — «Más»: las funciones EN RESERVA de un plan que el
 * entrenador ha vuelto a encender (Ajustes › En reserva,
 * lib/ajustes/funciones-en-reserva.ts), en la cabecera de su temporada
 * (`/athletes/[id]/temporada`). Cada entrada es un enlace: a su sección de
 * `/athletes/[id]/temporada/reserva?plan=<id>` o, «Comparar atletas», a
 * `/periodization/comparar`. Sin ninguna encendida no se pinta.
 *
 * La lista la arma el servidor (`entradasDelMas`,
 * lib/periodization/reserva-del-plan.ts): este componente solo la enseña.
 */

import * as React from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EntradaDeReserva } from "@/lib/periodization/reserva-del-plan";

export function MasDelPlan({ entradas }: { entradas: readonly EntradaDeReserva[] }) {
  if (entradas.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" className="min-h-11">
            <MoreHorizontal aria-hidden="true" />
            Más
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        {entradas.map((e) => (
          <DropdownMenuItem key={e.clave} className="min-h-11" render={<Link href={e.href} />}>
            {e.etiqueta}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
