"use client";

import * as React from "react";
import { ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccountMenuContent } from "@/components/auth/account-menu-content";

interface SidebarUserProps {
  displayName: string;
  email: string;
  /** `profiles.role`: decide si el menú ofrece «Tu cuenta» o «Tu perfil». */
  role?: string | null;
  /** true = el lateral se ve como carril: el menú se abre hacia la derecha. */
  riel?: boolean;
}

/**
 * La cuenta del entrenador al pie del lateral: iniciales, nombre y email, y
 * su menú (Tu cuenta / Cerrar sesión). Es el ÚNICO sitio de la app donde está
 * — la barra superior que la repetía arriba a la derecha ya no existe. En el
 * carril de iconos se queda en las iniciales, con el mismo menú.
 */
export function SidebarUser({ displayName, email, role, riel }: SidebarUserProps) {
  const initials = React.useMemo(() => {
    const parts = displayName.trim().split(/\s+/);
    const first = parts[0]?.charAt(0) ?? "";
    const second = parts[1]?.charAt(0) ?? "";
    return (first + second || first || "?").toUpperCase();
  }, [displayName]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="lg"
            className="h-auto min-h-11 w-full min-w-0 justify-start gap-2 px-2 py-1.5 riel:size-11 riel:min-w-11 riel:justify-center riel:p-0"
            aria-label="Menú de cuenta"
          />
        }
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-campo text-[13px] font-semibold text-sidebar-tenue">
          {initials}
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-start text-left riel:hidden">
          <span className="w-full truncate text-sm font-medium text-foreground">
            {displayName}
          </span>
          <span className="w-full truncate text-[13px] text-sidebar-tenue">
            {email}
          </span>
        </span>
        <ChevronsUpDown
          className="size-4 shrink-0 text-muted-foreground riel:hidden"
          aria-hidden="true"
        />
      </DropdownMenuTrigger>
      <AccountMenuContent
        displayName={displayName}
        email={email}
        role={role}
        side={riel ? "right" : "top"}
        align={riel ? "end" : "start"}
      />
    </DropdownMenu>
  );
}
