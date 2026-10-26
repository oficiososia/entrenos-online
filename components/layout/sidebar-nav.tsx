"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { esEntradaActiva, type NavItem } from "@/components/layout/nav-items";

interface SidebarNavProps {
  items: NavItem[];
  onNavigate?: () => void;
  /** true = el lateral se ve como carril: los iconos llevan tooltip. */
  conTooltip?: boolean;
}

/**
 * Lista de enlaces del lateral. Desplegado: icono + nombre en una fila de 44 px
 * (diana táctil del iPad). En el carril (`riel:`): icono con su nombre corto
 * DEBAJO, siempre visible — en un iPad no hay «pasar el ratón», así que el
 * tooltip es un extra y no la única forma de saber qué es cada icono. La
 * entrada activa va marcada igual en los dos modos.
 */
function NavLink({
  item,
  onNavigate,
  conTooltip,
}: {
  item: NavItem;
  onNavigate?: () => void;
  conTooltip?: boolean;
}) {
  const pathname = usePathname();
  const Icon = item.icon;
  const isActive = esEntradaActiva(item, pathname);

  return (
    <li>
      <Tooltip disabled={!conTooltip}>
        <TooltipTrigger
          render={
            <Link
              href={item.href}
              data-ayuda={item.ayuda}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              aria-label={item.label}
              className={cn(
                "group flex min-h-11 items-center gap-2 rounded-md border-l-2 border-transparent px-3 text-sm cursor-pointer transition-colors",
                "riel:min-h-14 riel:flex-col riel:justify-center riel:gap-1 riel:px-0.5",
                isActive
                  ? "bg-muted text-foreground border-l-accent font-medium"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            />
          }
        >
          <Icon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 riel:size-5",
              isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
            )}
          />
          <span className="truncate riel:hidden">{item.label}</span>
          <span
            aria-hidden="true"
            className="hidden w-full truncate text-center text-[10px] leading-tight riel:block"
          >
            {item.labelCorto ?? item.label}
          </span>
        </TooltipTrigger>
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    </li>
  );
}

export function SidebarNav({ items, onNavigate, conTooltip }: SidebarNavProps) {
  return (
    <ul className="flex flex-col gap-0.5" role="list">
      {items.map((item) => (
        <NavLink
          key={item.href}
          item={item}
          onNavigate={onNavigate}
          conTooltip={conTooltip}
        />
      ))}
    </ul>
  );
}
