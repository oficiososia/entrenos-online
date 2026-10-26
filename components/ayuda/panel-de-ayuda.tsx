"use client";

/**
 * panel-de-ayuda.tsx — «¿Qué quieres hacer?»: la hoja que abre el botón de
 * ayuda. Un buscador y la lista de tareas, con las de la pantalla actual
 * primero y el resto por sección (`agruparTareas`, `lib/ayuda/buscar.ts`).
 * Tocar una tarea cierra la hoja y empieza su paso a paso.
 */

import * as React from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { agruparTareas } from "@/lib/ayuda/buscar";
import { TAREAS_DE_AYUDA } from "@/lib/ayuda/tareas";

export function PanelDeAyuda({
  abierto,
  onAbierto,
  onElegir,
}: {
  abierto: boolean;
  onAbierto: (abierto: boolean) => void;
  onElegir: (tareaId: string) => void;
}) {
  const ruta = usePathname();
  const [busqueda, setBusqueda] = React.useState("");
  const grupos = agruparTareas(TAREAS_DE_AYUDA, ruta, busqueda);

  return (
    <Sheet
      open={abierto}
      onOpenChange={(o) => {
        onAbierto(o);
        if (!o) setBusqueda("");
      }}
    >
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="gap-3 border-b border-border">
          <SheetTitle className="text-lg">¿Qué quieres hacer?</SheetTitle>
          <label className="relative block">
            <span className="sr-only">Buscar</span>
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar"
              className="h-11 pl-9 text-base md:text-sm"
            />
          </label>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-2 py-3">
          {grupos.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">Nada con «{busqueda}».</p>
          ) : (
            grupos.map((g) => (
              <section key={g.clave} className="mb-4 flex flex-col">
                <h3 className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.titulo}</h3>
                <ul className="flex flex-col">
                  {g.tareas.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        data-ayuda-tarea={t.id}
                        onClick={() => onElegir(t.id)}
                        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-foreground active:bg-muted"
                      >
                        <span className="flex-1">{t.titulo}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{t.pasos.length} pasos</span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
