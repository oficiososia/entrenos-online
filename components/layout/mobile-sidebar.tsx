"use client";

import * as React from "react";
import Link from "next/link";
import { Dumbbell, Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarContent } from "@/components/layout/sidebar-content";
import { SidebarSearchButton } from "@/components/layout/sidebar-search-button";
import { BotonDeAyuda } from "@/components/ayuda/boton-de-ayuda";

interface MobileSidebarProps {
  displayName: string;
  email: string;
  role?: string | null;
}

/**
 * Por debajo de 1024 px el lateral no cabe como columna: esta barrita (solo
 * móvil, `lg:hidden`) lleva el botón que lo abre como cajón, la marca y la
 * lupa de la paleta. NO es la barra superior de antes: sin migas, sin título
 * y sin cuenta — el cajón trae el lateral entero (tema y cuenta incluidos).
 * Sin ella, en el móvil no habría forma de navegar.
 *
 * Su alto es `--mobile-bar-height` (0 en escritorio, ver `app/globals.css`),
 * que usan los elementos `sticky` de las páginas para pegarse justo debajo.
 */
export function MobileSidebar({ displayName, email, role }: MobileSidebarProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <div className="sticky top-0 z-30 flex h-[var(--mobile-bar-height)] items-center gap-1 border-b border-border bg-background/95 px-1 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Abrir menú"
              className="size-11"
            />
          }
        >
          <Menu className="size-5" aria-hidden="true" />
        </SheetTrigger>
        <SheetContent
          side="left"
          className="w-[var(--sidebar-width)] p-0 sm:max-w-[var(--sidebar-width)]"
        >
          <SheetTitle className="sr-only">Navegación</SheetTitle>
          <SidebarContent
            displayName={displayName}
            email={email}
            role={role}
            onItemSelect={() => setOpen(false)}
            enCajon
          />
        </SheetContent>
      </Sheet>
      <Link
        href="/dashboard"
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-1"
      >
        <Dumbbell className="size-5 shrink-0 text-primary" aria-hidden />
        <span className="truncate font-semibold tracking-tight text-foreground">
          Entrenos Online
        </span>
      </Link>
      <SidebarSearchButton soloIcono />
      <BotonDeAyuda soloIcono />
    </div>
  );
}
