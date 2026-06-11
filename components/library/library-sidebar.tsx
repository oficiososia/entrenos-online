import * as React from "react";
import Link from "next/link";
import { Layers, Flame, Snowflake, Dumbbell, Waves, Bike, Activity } from "lucide-react";
import { SidebarTipo, SidebarDisc } from "@/lib/library/types";

interface SidebarNode {
  type: SidebarTipo;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIDEBAR_NODES: SidebarNode[] = [
  { type: "block", label: "Bloques", icon: Layers },
  { type: "warmup", label: "Calentamientos", icon: Flame },
  { type: "cooldown", label: "Cooldowns", icon: Snowflake },
  { type: "session", label: "Sesiones sueltas", icon: Dumbbell },
];

const DISCIPLINES: { code: SidebarDisc; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { code: "natacion", label: "Natación", icon: Waves },
  { code: "ciclismo", label: "Bici", icon: Bike },
  { code: "carrera", label: "Carrera", icon: Activity },
];

interface LibrarySidebarProps {
  activeType: SidebarTipo;
  activeDisc: SidebarDisc;
}

export function LibrarySidebar({ activeType, activeDisc }: LibrarySidebarProps) {
  return (
    <nav className="w-64 border-r pr-4 flex flex-col gap-6" data-testid="library-sidebar">
      <div className="px-3 py-2">
        <h2 className="mb-4 px-4 text-lg font-semibold tracking-tight">Biblioteca</h2>
        <div className="space-y-4">
          {SIDEBAR_NODES.map((node) => {
            const Icon = node.icon;
            const isTypeActive = activeType === node.type;
            
            return (
              <div key={node.type} className="space-y-1">
                <div className="flex items-center gap-2 px-4 py-1.5 text-sm font-medium text-muted-foreground">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{node.label}</span>
                </div>
                <div className="pl-6 space-y-1">
                  {DISCIPLINES.map((disc) => {
                    const DiscIcon = disc.icon;
                    const isActive = isTypeActive && activeDisc === disc.code;
                    return (
                      <Link
                        key={disc.code}
                        href={`/library?type=${node.type}&disc=${disc.code}`}
                        replace
                        aria-current={isActive ? "page" : undefined}
                        className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          isActive
                            ? "bg-primary text-primary-foreground font-medium"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <DiscIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{disc.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
