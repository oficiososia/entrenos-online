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
  Wrench,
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
  { type: "cooldown", label: "Vueltas a la calma", icon: Snowflake },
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
  // Gimnasio (2026-08-11): mismo icono que StrengthBody usa para fuerza en
  // toda la app (assignment-detail-sheet.tsx). No colisiona con la pestaña de
  // TIPO "Sesiones" (arriba, también Dumbbell): esa fila entera se oculta
  // cuando la disciplina activa es gimnasio, así que las dos nunca se ven a
  // la vez — ver el guard de `typeActual !== "transition"` más abajo.
  { code: "gimnasio", label: "Gimnasio", icon: Dumbbell },
];

/* -------------------------------------------------------------------------- */
/* LibraryTopbar                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Barra horizontal superior de la biblioteca.
 * – Lado izquierdo: pestañas de tipo (Bloques / Calentamientos / Vueltas a la
 *   calma / Sesiones / Transiciones).
 * – Centro: separador + pills de disciplina (Natación / Bici / Carrera).
 * – Lado derecho: CTA de nuevo elemento, seguido del icono de "Migrar
 *   familias" (herramienta puntual, ver comentario junto a ese `<Link>`).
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
      {/* ── Pestañas de tipo ──
          Gimnasio no tiene bloques/calentamientos/cooldowns/sesiones/
          transiciones — su "catálogo" son los 39 ejercicios, una superficie
          propia (ver GimnasioLibraryPanel en la página). Se oculta la fila
          entera en vez de dejarla enseñando pestañas que no significan nada
          para esa disciplina — mismo criterio que ya usa esta barra para
          ocultar las pills de disciplina en type=transition, justo abajo. */}
      {discActual !== "gimnasio" ? (
        <>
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
        </>
      ) : null}

      {/* ── Pills de disciplina ──
          Una transición combina dos disciplinas (bici→carrera, nado→carrera…):
          el filtro mono-disciplina no aplica, así que se oculta entero junto
          con el separador (docs/specs/biblioteca-transiciones/design.md §5).
          Se mantienen visibles con disc=gimnasio a propósito: son la única
          forma de VOLVER a una disciplina de escalera desde Gimnasio, ahora
          que la fila de pestañas de tipo se oculta para esa disciplina. */}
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

      {/* ── CTA derecho ──
          FUERA con disc=gimnasio, a propósito. Sus cuatro opciones llevan a
          `/library/new?kind=…` y a `/sessions/new`, y el formulario de pieza
          (new-piece-form.tsx) solo ofrece natación, ciclismo y carrera:
          `workout_blocks` con `discipline_id = 4` son 0 filas. Desde esta
          pestaña el botón no podía crear NADA de gimnasio — te sacaba de la
          pestaña sin decirlo. Esta misma barra ya oculta la fila de tipos por
          esta razón exacta (arriba) y se dejaba el botón. El catálogo de
          gimnasio es una lista cerrada: la pantalla lo dice con palabras, en
          su pie, en vez de ofrecer un botón que se sabe que no funciona. */}
      {discActual !== "gimnasio" ? <LibraryNewCta /> : null}

      {/* ── Herramienta puntual: migración retroactiva de familias ──
          Vivía en el nav lateral de biblioteca (retirado — ver
          library-sidebar.tsx en el historial); este topbar persistente es su
          único punto de entrada real hoy fuera de escribir la URL a mano.
          Icono solo (sin label visible) + `title` + `aria-label`: mismo
          patrón que ThemeToggle (layout/theme-toggle.tsx) para un utility
          button de esta fila.
          POSICIÓN — a propósito DESPUÉS de "Nuevo", no antes: esta fila ya
          iba muy justa de ancho a 1280px (portátil típico) incluso ANTES de
          tocar nada (medido en vivo quitando esta pieza por completo — sigue
          sin sobrar nada). Poniendo el link ANTES de "Nuevo" el que se caía a
          una 2ª línea, desalineado, era el CTA primario — el peor sitio para
          perder una línea. Puesto DESPUÉS, si algo tiene que ceder ante poco
          ancho es este icono suelto (uso puntual) — "Nuevo" no se mueve nunca
          respecto a como estaba, porque nada nuevo se antepone a él en el
          flujo. Sin badge de recuento: el contador exigiría una query extra
          en CADA carga de biblioteca por un enlace que se visita rara vez —
          el total ya vive en la propia página de destino. */}
      {/* Tampoco en gimnasio: las familias son de las disciplinas con escalera
          (zona × objetivo × 10 niveles), y gimnasio no tiene ninguna. Es el
          mismo error que el de "Nuevo", más pequeño. */}
      {discActual !== "gimnasio" ? (
        <>
          <div className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          <Link
            href="/library/admin/migrate-families"
            title="Migrar familias — agrupa bloques sin familia asignada"
            aria-label="Migrar familias — agrupa bloques sin familia asignada"
            className={cn(
              "flex items-center justify-center rounded-md p-1.5 text-muted-foreground transition-colors duration-100",
              "hover:bg-muted hover:text-foreground",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
            )}
          >
            <Wrench className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Migrar familias</span>
          </Link>
        </>
      ) : null}
    </div>
  );
}
