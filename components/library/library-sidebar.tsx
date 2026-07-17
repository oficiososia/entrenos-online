import * as React from "react";
import Link from "next/link";
import {
  Layers,
  Flame,
  Snowflake,
  Dumbbell,
  Waves,
  Bike,
  Activity,
  Wrench,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { SidebarTipo, SidebarDisc } from "@/lib/library/types";

/* -------------------------------------------------------------------------- */
/* Configuración estática                                                      */
/* -------------------------------------------------------------------------- */

interface TypeNode {
  type: SidebarTipo;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TYPE_NODES: TypeNode[] = [
  { type: "block", label: "Bloques", icon: Layers },
  { type: "warmup", label: "Calentamientos", icon: Flame },
  { type: "cooldown", label: "Cooldowns", icon: Snowflake },
  { type: "session", label: "Sesiones sueltas", icon: Dumbbell },
];

interface DiscNode {
  code: SidebarDisc;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DISC_NODES: DiscNode[] = [
  { code: "natacion", label: "Natación", icon: Waves },
  { code: "ciclismo", label: "Bici", icon: Bike },
  { code: "carrera", label: "Carrera", icon: Activity },
];

/* -------------------------------------------------------------------------- */
/* LibrarySidebar — nav lateral jerárquica (Server Component)                 */
/* -------------------------------------------------------------------------- */

export interface LibrarySidebarProps {
  activeType: SidebarTipo;
  activeDisc: SidebarDisc;
}

/**
 * Nav vertical jerárquica: Tipo → Disciplina.
 * 4 tipos de contenido, cada uno con 3 disciplinas como sub-ítems.
 * Renderiza como Server Component puro (sin estado de cliente).
 */
export function LibrarySidebar({
  activeType,
  activeDisc,
}: LibrarySidebarProps) {
  return (
    <nav
      aria-label="Navegación de biblioteca"
      data-testid="library-sidebar"
      className="flex w-[210px] shrink-0 flex-col gap-0.5"
    >
      {TYPE_NODES.map((node) => {
        const TypeIcon = node.icon;
        const isTypeActive = activeType === node.type;

        return (
          <div key={node.type} className="mb-1">
            {/* Cabecera del tipo — no es un link, solo etiqueta */}
            <div
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium",
                isTypeActive
                  ? "text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <TypeIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>{node.label}</span>
            </div>

            {/* Sub-ítems de disciplina */}
            <div className="ml-4 mt-0.5 space-y-0.5 border-l pl-2">
              {DISC_NODES.map((disc) => {
                const DiscIcon = disc.icon;
                const isActive = isTypeActive && activeDisc === disc.code;

                return (
                  <Link
                    key={disc.code}
                    href={`/library?type=${node.type}&disc=${disc.code}`}
                    replace
                    scroll={false}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors duration-100",
                      "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                      isActive
                        ? "bg-primary/10 text-primary font-semibold"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <DiscIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{disc.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Herramienta de uso puntual (no de flujo diario) — separada del resto
          de la nav con un borde. Antes solo alcanzable escribiendo la URL a
          mano (docs/specs/gaps-ui-objetivos.md "Objetivo 4", punto 4). */}
      <div className="mt-2 border-t pt-2">
        <Link
          href="/library/admin/migrate-families"
          className={cn(
            "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors duration-100",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
            "hover:bg-muted hover:text-foreground",
          )}
        >
          <Wrench className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Migrar familias</span>
        </Link>
      </div>
    </nav>
  );
}
