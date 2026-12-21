"use client";

/**
 * acciones-de-atletas.tsx — LAS ACCIONES DE LA CABECERA DE ATLETAS
 * (`app/(app)/athletes/page.tsx`): Invitar, Segmentos, Importar de
 * TrainingPeaks y Nuevo atleta, en su isla blanca.
 *
 * En el móvil (< 640 px) las cuatro apiladas hacían un bloque de unos 230 px
 * (pulido 3, 21-dic-2026): ahí solo queda «Nuevo atleta», la acción principal,
 * y un «…» con las otras tres. El diálogo de Invitar es el MISMO en los dos
 * tamaños: el menú lo abre desde fuera (`abierto`), así no hay dos copias con
 * su estado.
 */
import * as React from "react";
import Link from "next/link";
import { Ellipsis, Flag, Send, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IslaDeAcciones } from "@/components/layout/cabecera-de-marca";
import { InvitarAtleta } from "@/components/athletes/altas/invitar-atleta";
import { NewAthleteDialog } from "@/components/athletes/new-athlete-dialog";
import { altaDisponible } from "@/lib/altas/cuestionario";

const BOTON = "min-h-11 px-3 text-sm";
/** Lo que en el móvil pasa al «…». */
const SOLO_ANCHO = `${BOTON} max-sm:hidden`;

export function AccionesDeAtletas({
  invitar,
}: {
  /** Lo que necesita «Invitar»; `null` si no se pudo leer (no sale). */
  invitar: Omit<React.ComponentProps<typeof InvitarAtleta>, "triggerClassName" | "abierto" | "onAbiertoChange"> | null;
}) {
  const [invitando, setInvitando] = React.useState(false);
  const sePuedeInvitar = invitar != null && altaDisponible();

  return (
    <IslaDeAcciones>
      {invitar ? (
        <InvitarAtleta
          {...invitar}
          triggerClassName={SOLO_ANCHO}
          abierto={invitando}
          onAbiertoChange={setInvitando}
        />
      ) : null}
      <Button variant="outline" render={<Link href="/athletes/segmentos" />} className={SOLO_ANCHO}>
        <Flag aria-hidden="true" />
        Segmentos
      </Button>
      <Button variant="outline" render={<Link href="/athletes/importar" />} className={SOLO_ANCHO}>
        <Upload aria-hidden="true" />
        Importar de TrainingPeaks
      </Button>
      <NewAthleteDialog triggerClassName={BOTON} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              aria-label="Más acciones"
              title="Más acciones"
              className="size-11 sm:hidden"
            />
          }
        >
          <Ellipsis aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-56">
          {invitar ? (
            <DropdownMenuItem disabled={!sePuedeInvitar} onClick={() => setInvitando(true)}>
              <Send aria-hidden="true" />
              {sePuedeInvitar ? "Invitar" : "Invitar · falta el responsable de los datos"}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem render={<Link href="/athletes/segmentos" />}>
            <Flag aria-hidden="true" />
            Segmentos
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/athletes/importar" />}>
            <Upload aria-hidden="true" />
            Importar de TrainingPeaks
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </IslaDeAcciones>
  );
}
