"use client";

import * as React from "react";
import Link from "next/link";
import {
  Plus,
  ChevronDown,
  Download,
  Flame,
  Snowflake,
  Dumbbell,
  PenLine,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";

export function LibraryNewCta() {
  // «Entreno» abre el panel «Escribir un entreno» sin coordenada: el entrenador
  // elige disciplina, zona, bloque y nivel allí. Fuera del layout de la
  // biblioteca el contexto es null y esa entrada no se pinta.
  const escribirEntreno = useEscribirEntreno();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-haspopup="menu"
            aria-label="Crear nuevo elemento de biblioteca"
            data-ayuda="biblioteca-nuevo"
            className="flex items-center gap-1.5"
          />
        }
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>Nuevo</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {escribirEntreno ? (
          <DropdownMenuItem onClick={() => escribirEntreno.abrir({})}>
            <PenLine className="h-4 w-4" aria-hidden="true" />
            Entreno
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem render={<Link href="/library/new?kind=warmup" />}>
          <Flame className="h-4 w-4" aria-hidden="true" />
          Calentamiento
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=cooldown" />}>
          <Snowflake className="h-4 w-4" aria-hidden="true" />
          Vuelta a la calma
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/sessions/new" />}>
          <Dumbbell className="h-4 w-4" aria-hidden="true" />
          Sesión
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=import_tp" />} className="pointer-coarse:min-h-11" data-ayuda="biblioteca-importar-tp">
          <Download className="h-4 w-4" aria-hidden="true" />
          Importar de TrainingPeaks
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
