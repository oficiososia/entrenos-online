"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Layers,
  Flame,
  Snowflake,
  Dumbbell,
  Waves,
  Bike,
  Activity,
  Shuffle,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { SidebarTipo, SidebarDisc } from "@/lib/library/types";
import { LibraryNewCta } from "@/components/library/library-new-cta";

/* -------------------------------------------------------------------------- */
/* Configuración estática                                                      */
/* -------------------------------------------------------------------------- */

interface TypeTab {
  type: SidebarTipo;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TYPE_TABS: TypeTab[] = [
  { type: "block", label: "Bloques", icon: Layers },
  { type: "warmup", label: "Calentamientos", icon: Flame },
  { type: "cooldown", label: "Cooldowns", icon: Snowflake },
  { type: "session", label: "Sesiones", icon: Dumbbell },
  { type: "transition", label: "Transiciones", icon: Shuffle },
];

interface DiscPill {
  code: SidebarDisc;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DISC_PILLS: DiscPill[] = [
  { code: "natacion", label: "Natación", icon: Waves },
  { code: "ciclismo", label: "Bici", icon: Bike },
  { code: "carrera", label: "Carrera", icon: Activity },
];

/* -------------------------------------------------------------------------- */
/* LibraryTopbar                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Barra horizontal superior de la biblioteca.
 * – Lado izquierdo: pestañas de tipo (Bloques / Calentamientos / Cooldowns / Sesiones).
 * – Centro: separador + pills de disciplina (Natación / Bici / Carrera).
 * – Lado derecho: CTA de nuevo elemento.
 *
 * Lee `type` y `disc` de los search-params; los defaults son "block" y "natacion".
 */
export function LibraryTopbar() {
  const params = useSearchParams();

  const typeActual = (params.get("type") ?? "block") as SidebarTipo;
  const discActual = (params.get("disc") ?? "natacion") as SidebarDisc;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-2 border-b bg-background px-3 py-2",
      )}
      role="navigation"
      aria-label="Filtros de biblioteca"
    >
      {/* ── Pestañas de tipo ── */}
      {TYPE_TABS.map(({ type, label, icon: Icon }) => {
        const isActive = typeActual === type;
        return (
          <Link
            key={type}
            href={`/library?type=${type}&disc=${discActual}`}
            replace
            scroll={false}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 border-b-2 px-1 pb-2 pt-1 text-sm font-medium transition-colors duration-100",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              isActive
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}

      {/* ── Pills de disciplina ──
          Una transición combina dos disciplinas (bici→carrera, nado→carrera…):
          el filtro mono-disciplina no aplica, así que se oculta entero junto
          con el separador (docs/specs/biblioteca-transiciones/design.md §5). */}
      {typeActual !== "transition" ? (
        <>
          <div className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          {DISC_PILLS.map(({ code, label, icon: Icon }) => {
            const isActive = discActual === code;
            return (
              <Link
                key={code}
                href={`/library?type=${typeActual}&disc=${code}`}
                replace
                scroll={false}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors duration-100",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  isActive
                    ? "bg-primary/10 text-primary font-medium"
                    : "border text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </>
      ) : null}

      {/* ── Espaciador ── */}
      <div className="flex-1" />

      {/* ── CTA derecho ── */}
      <LibraryNewCta />
    </div>
  );
}
