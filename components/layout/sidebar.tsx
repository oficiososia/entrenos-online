"use client";

import * as React from "react";

import { SidebarContent } from "@/components/layout/sidebar-content";

interface SidebarProps {
  displayName: string;
  email: string;
  role?: string | null;
}

/**
 * Lateral de escritorio (≥ 1024 px). Nunca desaparece: plegado se queda en un
 * carril de iconos (`--sidebar-rail-width`) con las mismas acciones. El ancho
 * lo decide la variante CSS `riel:` según `data-lateral` (ver
 * `lateral-estado.ts`); por debajo de 1024 px se oculta y el mismo contenido
 * se abre como cajón desde `mobile-sidebar.tsx`.
 */
export function CollapsibleSidebar({ displayName, email, role }: SidebarProps) {
  return (
    <aside
      id="app-sidebar"
      aria-label="Barra lateral"
      className={[
        "hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:flex-col",
        "lg:w-[var(--sidebar-width)] lg:riel:w-[var(--sidebar-rail-width)]",
        "lg:border-r lg:border-sidebar-border lg:bg-sidebar",
        "overflow-hidden transition-[width] duration-300 ease-in-out",
      ].join(" ")}
    >
      <SidebarContent displayName={displayName} email={email} role={role} />
    </aside>
  );
}
