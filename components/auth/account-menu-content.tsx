"use client";

import * as React from "react";
import Link from "next/link";
import { LogOut, User as UserIcon } from "lucide-react";

import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { submitLogoutForm } from "@/lib/auth/logout-form";

interface AccountMenuContentProps {
  displayName: string;
  email: string;
  /** Alineación/lado del popover — cada trigger lo posiciona distinto
   * (header: hacia abajo por defecto; sidebar: hacia arriba, pegado al pie). */
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
}

/**
 * Contenido del menú de cuenta (nombre+email, "Mi perfil", "Cerrar sesión"),
 * compartido por los DOS triggers visuales de cuenta que conviven a
 * propósito en cada página:
 *  - `components/auth/user-menu.tsx` — avatar compacto en el header,
 *    SIEMPRE visible (también con el sidebar colapsado o en móvil).
 *  - `components/layout/sidebar-user.tsx` — nombre+email+chevron al pie del
 *    sidebar, con más contexto pero que desaparece si el coach lo colapsa.
 *
 * Antes cada uno definía su propio `<DropdownMenuContent>` por separado y
 * habían divergido: el del header tenía "Mi perfil" como
 * `<DropdownMenuItem disabled>` (sin href ni onClick — no hacía nada) mientras
 * el del sidebar sí navegaba a `/perfil`. Compartir este contenido hace
 * estructuralmente imposible que los dos vuelvan a desincronizarse.
 */
export function AccountMenuContent({
  displayName,
  email,
  align = "end",
  side,
}: AccountMenuContentProps) {
  return (
    <DropdownMenuContent align={align} side={side} className="min-w-56">
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <div className="flex flex-col">
            <span className="text-sm font-medium text-foreground">
              {displayName}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {email}
            </span>
          </div>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem render={<Link href="/perfil" />}>
        <UserIcon className="size-4" />
        Mi perfil
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={submitLogoutForm}>
        <LogOut className="size-4" />
        Cerrar sesión
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
