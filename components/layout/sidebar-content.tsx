"use client";

import * as React from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LogoTritones, PieByNexo, SimboloTritones } from "@/components/brand/logo-tritones";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
} from "@/components/layout/nav-items";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { SidebarUser } from "@/components/layout/sidebar-user";
import { SidebarSearchButton } from "@/components/layout/sidebar-search-button";
import { BotonDeAyuda } from "@/components/ayuda/boton-de-ayuda";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useSidebarCollapse } from "@/components/layout/sidebar-collapse-provider";

interface SidebarContentProps {
  displayName: string;
  email: string;
  role?: string | null;
  /** Called whenever an interactive element is clicked — used by the mobile
   * drawer to auto-close. */
  onItemSelect?: () => void;
  /** true = pintado dentro del cajón móvil: sin botón de plegar y nunca carril. */
  enCajon?: boolean;
}

/**
 * Contenido del lateral, el mismo en escritorio (`sidebar.tsx`) y en el cajón
 * móvil (`mobile-sidebar.tsx`). De arriba abajo:
 *  - marca + botón de plegar/desplegar (solo escritorio);
 *  - «Buscar… Ctrl K», que abre la paleta de comandos;
 *  - las secciones, y al pie Consumo IA, Ajustes y el tema;
 *  - la cuenta del entrenador con su menú.
 *
 * Todo lo que antes vivía en la barra superior está aquí, a la vista. Plegado
 * (variante `riel:`) cada cosa se queda en su icono, en el mismo orden.
 */
export function SidebarContent({
  displayName,
  email,
  role,
  onItemSelect,
  enCajon = false,
}: SidebarContentProps) {
  const { riel: rielEscritorio, toggle } = useSidebarCollapse();
  const riel = !enCajon && rielEscritorio;

  const filterNavItems = (items: typeof PRIMARY_NAV_ITEMS) => {
    return items.filter((item) => {
      if (!item.roles) return true;
      if (!role) return false;
      return item.roles.includes(role);
    });
  };

  const primaryItems = filterNavItems(PRIMARY_NAV_ITEMS);
  const secondaryItems = filterNavItems(SECONDARY_NAV_ITEMS);

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Marca + plegar */}
      <div className="flex shrink-0 items-center gap-2 px-3 pt-5 pb-2 riel:flex-col riel:px-0 riel:pt-3">
        <Link
          href="/dashboard"
          onClick={onItemSelect}
          aria-label="Tritones Rioja by Nexo, ir a inicio"
          className="flex min-h-11 min-w-0 flex-1 items-end gap-2 rounded-[10px] px-2 foco riel:flex-none riel:justify-center riel:px-0"
        >
          <LogoTritones alto={46} className="riel:hidden" />
          <SimboloTritones size={36} etiqueta="" className="hidden riel:block" />
        </Link>
        {enCajon ? null : (
          <Button
            variant="ghost"
            size="icon"
            aria-label={riel ? "Desplegar menú lateral" : "Plegar menú lateral"}
            aria-expanded={!riel}
            aria-controls="app-sidebar"
            onClick={toggle}
            className="size-11 shrink-0 rounded-full text-sidebar-tenue"
          >
            {riel ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </Button>
        )}
      </div>

      {/* Buscar y la ayuda («¿Qué quieres hacer?»), arriba en todas las pantallas */}
      <div className="flex shrink-0 flex-col gap-1 px-3 pt-2 riel:px-2">
        <SidebarSearchButton onOpen={onItemSelect} />
        <BotonDeAyuda onAbrir={onItemSelect} />
      </div>

      {/* Secciones */}
      <nav
        aria-label="Navegación principal"
        className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-3 riel:px-1"
      >
        <SidebarNav items={primaryItems} onNavigate={onItemSelect} conTooltip={riel} />

        <div className="mt-auto flex flex-col gap-2">
          <Separator />
          <div className="flex flex-col gap-0.5">
            <SidebarNav items={secondaryItems} onNavigate={onItemSelect} conTooltip={riel} />
            <ThemeToggle comoFila side={riel ? "right" : "top"} align="start" />
          </div>
        </div>
      </nav>

      {/* Pie: la cuenta del entrenador, a todo lo ancho (nombre y email sin
          recortar por un botón vecino). */}
      <div className="flex shrink-0 justify-center p-2">
        <SidebarUser displayName={displayName} email={email} role={role} riel={riel} />
      </div>
      {/* «by Nexo» abajo, discreto (arriba solo el logo de Tritones). Plegado no cabe. */}
      <PieByNexo className="shrink-0 riel:hidden" />
    </div>
  );
}
