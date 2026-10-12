"use client";

import * as React from "react";
import { Moon, Sun, Monitor } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  /** `outline` en las pantallas sueltas (login, /dev/design); `ghost` en el lateral. */
  variant?: "outline" | "ghost";
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  className?: string;
  /**
   * true = una fila más del lateral («Tema», con el mismo aspecto que Consumo
   * IA y Ajustes); en el carril de iconos, icono con «Tema» debajo. Así se
   * sabe qué es sin pasar el ratón (iPad) y no le roba ancho a la cuenta.
   */
  comoFila?: boolean;
}

/**
 * Conmutador de tema (claro / oscuro / sistema). Lo usan el pie del lateral
 * de la app (`sidebar-content.tsx`), la pantalla de acceso
 * (`app/(auth)/layout.tsx`) y el catálogo de diseño (`/dev/design`).
 */
export function ThemeToggle({
  variant = "outline",
  side,
  align = "end",
  className,
  comoFila = false,
}: ThemeToggleProps) {
  const { setTheme } = useTheme();

  return (
    <DropdownMenu>
      {comoFila ? (
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label="Cambiar tema"
              className={cn(
                "group flex min-h-11 w-full items-center gap-2 rounded-md border-l-2 border-transparent px-3 text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground",
                "riel:min-h-14 riel:flex-col riel:justify-center riel:gap-1 riel:px-0.5",
                className,
              )}
            />
          }
        >
          <span className="relative flex size-4 shrink-0 items-center justify-center riel:size-5">
            <Sun aria-hidden="true" className="size-4 scale-100 rotate-0 transition-all riel:size-5 dark:scale-0 dark:-rotate-90" />
            <Moon aria-hidden="true" className="absolute size-4 scale-0 rotate-90 transition-all riel:size-5 dark:scale-100 dark:rotate-0" />
          </span>
          <span className="truncate riel:w-full riel:text-center riel:text-[10px] riel:leading-tight">
            Tema
          </span>
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          render={
            <Button
              variant={variant}
              size="icon"
              aria-label="Cambiar tema"
              className={cn("relative", className)}
            />
          }
        >
          <Sun className="size-4 scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
          <Moon className="absolute size-4 scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
          <span className="sr-only">Cambiar tema</span>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent side={side} align={align}>
        <DropdownMenuItem onClick={() => setTheme("light")}>
          <Sun className="mr-2 size-4" />
          Claro
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          <Moon className="mr-2 size-4" />
          Oscuro
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          <Monitor className="mr-2 size-4" />
          Sistema
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
