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
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { SidebarTipo, SidebarDisc } from "@/lib/library/types";

/* -------------------------------------------------------------------------- */
/* Static config                                                               */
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
  { type: "session", label: "Sesiones", icon: Dumbbell },
];

interface DiscNode {
  code: SidebarDisc;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DISC_NODES: DiscNode[] = [
  { code: "natacion", label: "Natación", icon: Waves },
  { code: "ciclismo", label: "Ciclismo", icon: Bike },
  { code: "carrera", label: "Carrera", icon: Activity },
];

/* -------------------------------------------------------------------------- */
/* Type switcher — horizontal segmented control (replaces inner sidebar)       */
/* -------------------------------------------------------------------------- */

interface LibraryTypeSwitcherProps {
  activeType: SidebarTipo;
  activeDisc: SidebarDisc;
}

/**
 * Horizontal segmented control to switch resource type
 * (Bloques · Calentamientos · Cooldowns · Sesiones). Discipline is preserved in
 * the link so the user stays on the same sport when switching type. Rendered as
 * links so the whole header stays a Server Component.
 */
export function LibraryTypeSwitcher({
  activeType,
  activeDisc,
}: LibraryTypeSwitcherProps) {
  return (
    <nav
      aria-label="Tipo de recurso"
      data-testid="library-type-switcher"
      className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-0.5"
    >
      {TYPE_NODES.map((node) => {
        const Icon = node.icon;
        const isActive = activeType === node.type;
        return (
          <Link
            key={node.type}
            href={`/library?type=${node.type}&disc=${activeDisc}`}
            replace
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              isActive
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{node.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/* -------------------------------------------------------------------------- */
/* Discipline switcher — used by list views (warmup/cooldown/session)          */
/* The block/sheet view keeps its own in-sheet discipline tabs.                */
/* -------------------------------------------------------------------------- */

interface LibraryDisciplineTabsProps {
  activeType: SidebarTipo;
  activeDisc: SidebarDisc;
}

export function LibraryDisciplineTabs({
  activeType,
  activeDisc,
}: LibraryDisciplineTabsProps) {
  return (
    <nav
      aria-label="Disciplina"
      className="inline-flex items-center gap-1 border-b"
    >
      {DISC_NODES.map((disc) => {
        const Icon = disc.icon;
        const isActive = activeDisc === disc.code;
        return (
          <Link
            key={disc.code}
            href={`/library?type=${activeType}&disc=${disc.code}`}
            replace
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              isActive
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{disc.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
