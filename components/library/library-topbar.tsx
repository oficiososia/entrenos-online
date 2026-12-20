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
  History,
  Table2,
  LayoutGrid,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { SidebarTipo, SidebarDisc } from "@/lib/library/types";
import { LibraryNewCta } from "@/components/library/library-new-cta";
import { useAvanceDeLaBiblioteca } from "@/components/library/avance-de-la-biblioteca";
import {
  CabeceraDeMarca,
  CifraDeCabecera,
  claseBotonDeCabecera,
} from "@/components/layout/cabecera-de-marca";

/* -------------------------------------------------------------------------- */
/* Configuración estática                                                      */
/* -------------------------------------------------------------------------- */

interface TypeTab {
  type: SidebarTipo;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TYPE_TABS: TypeTab[] = [
  { type: "block", label: "Entrenos", icon: Layers },
  { type: "warmup", label: "Calentamientos", icon: Flame },
  { type: "cooldown", label: "Vueltas a la calma", icon: Snowflake },
  { type: "session", label: "Sesiones", icon: Dumbbell },
  { type: "transition", label: "Transiciones", icon: Shuffle },
  // Fase 7: el historial de la biblioteca es una pestaña, no una hoja lateral.
  { type: "cambios", label: "Últimos cambios", icon: History },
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
 * Barra superior de la biblioteca. Rediseño iPhone (20-dic-2026): arriba la
 * CABECERA DE MARCA (título, el avance que publica el mapa, «Últimos cambios»
 * y «Ver hoja completa» como iconos y la única acción principal, Nuevo);
 * debajo el deporte como control segmentado y el tipo de pieza como chips.
 * Los destinos de cada enlace son los de siempre.
 *
 * Antes (barra horizontal):
 * – Lado izquierdo: pestañas de tipo (Bloques / Calentamientos / Vueltas a la
 *   calma / Sesiones / Transiciones).
 * – Centro: separador + pills de disciplina (Natación / Bici / Carrera).
 * – Lado derecho: CTA de nuevo elemento (la llave de «Migrar familias» salió
 *   de aquí el 11-oct; ver el comentario al final del componente).
 *
 * Lee `type` y `disc` de los search-params; los defaults son "block" y "natacion".
 */
export function LibraryTopbar() {
  const params = useSearchParams();
  const avance = useAvanceDeLaBiblioteca();

  const typeActual = (params.get("type") ?? "block") as SidebarTipo;
  const discActual = (params.get("disc") ?? "natacion") as SidebarDisc;
  const vistaHoja = params.get("vista") === "hoja";

  // «Últimos cambios» es un TIPO más (fase 7), pero se pinta como icono en la
  // cabecera: los chips son para el tipo de pieza.
  const chips = TYPE_TABS.filter((t) => t.type !== "cambios");
  const enCambios = typeActual === "cambios";

  return (
    <div className="flex shrink-0 flex-col gap-3 px-4 pt-4 sm:px-6">
      <CabeceraDeMarca
        compacta
        titulo="Biblioteca"
        cifras={
          avance && typeActual === "block" ? (
            <>
              <CifraDeCabecera
                valor={avance.bloques}
                texto={`de ${avance.bloquesTotal} bloques`}
                avance={avance.bloquesTotal ? avance.bloques / avance.bloquesTotal : 0}
                etiqueta={`${avance.bloques} de ${avance.bloquesTotal} bloques`}
              />
              <CifraDeCabecera
                valor={avance.niveles}
                texto={`de ${avance.nivelesTotal} niveles`}
                avance={avance.nivelesTotal ? avance.niveles / avance.nivelesTotal : 0}
                colorBarra="var(--marca-meta-sobre-oscuro)"
                etiqueta={`${avance.niveles} de ${avance.nivelesTotal} niveles`}
              />
            </>
          ) : null
        }
        acciones={
          <>
            {discActual !== "gimnasio" ? (
              <Link
                href={`/library?type=cambios&disc=${discActual}`}
                replace
                scroll={false}
                aria-label="Últimos cambios"
                title="Últimos cambios"
                aria-current={enCambios ? "page" : undefined}
                className={cn(claseBotonDeCabecera, enCambios && "bg-white text-[#0b6b64] hover:bg-white")}
              >
                <History className="size-5" aria-hidden="true" />
              </Link>
            ) : null}
            {typeActual === "block" && discActual !== "gimnasio" ? (
              <Link
                href={`/library?type=block&disc=${discActual}${vistaHoja ? "" : "&vista=hoja"}`}
                aria-label={vistaHoja ? "Ver mapa" : "Ver hoja completa"}
                title={vistaHoja ? "Ver mapa" : "Ver hoja completa"}
                className={claseBotonDeCabecera}
              >
                {vistaHoja ? (
                  <LayoutGrid className="size-5" aria-hidden="true" />
                ) : (
                  <Table2 className="size-5" aria-hidden="true" />
                )}
              </Link>
            ) : null}
            {/* FUERA con disc=gimnasio, a propósito: sus opciones llevan a
                `/library/new?kind=…` y a `/sessions/new`, y el formulario de
                pieza solo ofrece natación, ciclismo y carrera. El catálogo de
                gimnasio es una lista cerrada. */}
            {discActual !== "gimnasio" ? <LibraryNewCta enCabecera /> : null}
          </>
        }
      />

      <div
        className="flex min-w-0 flex-col gap-3"
        role="navigation"
        aria-label="Filtros de biblioteca"
      >
        {/* ── Deporte: control segmentado ──
            Una transición combina dos disciplinas: el filtro mono-disciplina
            no aplica y se oculta (docs/specs/biblioteca-transiciones/design.md
            §5). Visible con disc=gimnasio a propósito: es la única forma de
            VOLVER a una disciplina de escalera desde Gimnasio. */}
        {typeActual !== "transition" && !enCambios ? (
          <div
            role="group"
            aria-label="Deporte"
            className="flex w-full max-w-[440px] rounded-[11px] bg-secondary p-[3px]"
          >
            {DISC_PILLS.map(({ code, label }) => {
              const isActive = discActual === code;
              return (
                <Link
                  key={code}
                  href={`/library?type=${typeActual}&disc=${code}`}
                  replace
                  scroll={false}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-[38px] flex-1 items-center justify-center rounded-[8px] px-2 text-[15px] text-foreground transition-colors duration-100",
                    "pointer-coarse:h-11",
                    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    isActive
                      ? "bg-card font-semibold shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-[#636366]"
                      : "hover:bg-card/50",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        ) : null}

        {/* ── Tipo de pieza: chips desplazables ──
            Gimnasio no tiene bloques/calentamientos/vueltas/sesiones/
            transiciones (su catálogo son los ejercicios): la fila se oculta. */}
        {discActual !== "gimnasio" ? (
          <div className="lupa -mx-1 -my-1 flex items-center gap-2 overflow-x-auto px-1.5 py-1.5 no-scrollbar">
            {chips.map(({ type, label }) => {
              const isActive = typeActual === type;
              return (
                <Link
                  key={type}
                  href={`/library?type=${type}&disc=${discActual}`}
                  replace
                  scroll={false}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-9 flex-none items-center rounded-full px-3.5 text-[15px] transition-[color,background-color,scale] duration-150",
                    "pointer-coarse:h-11",
                    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    isActive
                      ? "bg-foreground font-semibold text-background"
                      : "bg-card text-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:bg-accent",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
