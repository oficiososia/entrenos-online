"use client";

/**
 * Los filtros del mapa de bloques: zona, objetivo y «Tiene algo que revisar»
 * (fase 7, 20-dic). Cambian la dirección (`hrefDelFiltro`); el mapa, que es
 * de servidor, filtra con lo que lee de ella. Lo monta `catalog-map.tsx`.
 *
 * Táctil primero (iPad): cada control mide 44 px y nada depende de pasar el
 * ratón por encima.
 */

import { SlidersHorizontal } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import { SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import { hrefDelFiltro, type FiltroDelMapa } from "@/lib/library/filtro-del-mapa";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Selector } from "@/components/ui/selector";

const CHIP =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[15px] tabular-nums transition-[color,background-color,scale] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

/**
 * Rediseño iPhone (20-dic-2026): Z1–Z8, Objetivo y «Tiene algo que revisar»
 * se van a una HOJA de Filtros que abre el botón «Filtros» (con cuántos hay
 * puestos). Los controles y lo que hacen son los mismos de antes.
 */
export function FiltrosDelMapa({ filtro }: { filtro: FiltroDelMapa }) {
  const router = useRouter();
  const params = useSearchParams();

  function ir(cambio: Partial<FiltroDelMapa>) {
    router.replace(hrefDelFiltro(params?.toString() ?? "", cambio), { scroll: false });
  }

  const puestos = (filtro.zona ? 1 : 0) + (filtro.objetivo ? 1 : 0) + (filtro.revisar ? 1 : 0);

  return (
    <div className="flex shrink-0 items-center justify-end gap-2">
      <Sheet>
        <SheetTrigger
          render={
            <button
              type="button"
              className="inline-flex h-11 items-center gap-2 rounded-[11px] bg-card px-3.5 text-base font-medium text-acento shadow-[inset_0_0_0_1px_var(--border)] transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            />
          }
        >
          <SlidersHorizontal className="size-[18px]" aria-hidden />
          Filtros
          {puestos > 0 ? (
            <span className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-primary px-1.5 text-[13px] font-semibold text-primary-foreground">
              {puestos}
              <span className="sr-only"> puestos</span>
            </span>
          ) : null}
        </SheetTrigger>
        <SheetContent side="right" className="w-[min(100vw,380px)] gap-0 bg-background p-0 sm:max-w-[380px]">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-3">
            <button
              type="button"
              onClick={() => ir({ zona: null, objetivo: null, revisar: false })}
              disabled={puestos === 0}
              className="inline-flex min-h-11 items-center rounded-[10px] px-2 text-base text-acento disabled:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              Restablecer
            </button>
            <SheetTitle className="text-[17px] font-semibold text-foreground">Filtros</SheetTitle>
            <SheetClose
              render={
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center rounded-[10px] px-2 text-base font-semibold text-acento focus-visible:outline-2 focus-visible:outline-ring"
                />
              }
            >
              Hecho
            </SheetClose>
          </div>
          <div className="flex flex-col gap-5 overflow-y-auto p-4" role="group" aria-label="Filtrar bloques">
            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] text-muted-foreground uppercase">Zona</h2>
              <div className="lupa grid grid-cols-4 gap-2 rounded-xl bg-card p-2 shadow-tarjeta">
                {SCAFFOLD_ZONE_CODES.map((z) => {
                  const on = filtro.zona === z;
                  return (
                    <button
                      key={z}
                      type="button"
                      aria-pressed={on}
                      onClick={() => ir({ zona: on ? null : z })}
                      className={cn(
                        CHIP,
                        on ? "bg-primary font-semibold text-primary-foreground" : "bg-secondary text-foreground",
                      )}
                    >
                      {z}
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] text-muted-foreground uppercase">Objetivo</h2>
              <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-card px-4 text-base text-foreground shadow-tarjeta">
                <span>Objetivo</span>
                <Selector
                  envoltorio="min-w-0"
                  className="bg-transparent text-right text-base text-acento shadow-none hover:bg-transparent dark:bg-transparent dark:hover:bg-transparent"
                  value={filtro.objetivo ?? ""}
                  onChange={(e) => ir({ objetivo: e.target.value || null })}
                >
                  <option value="">Todos</option>
                  {SCAFFOLD_OBJECTIVES.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.name}
                    </option>
                  ))}
                </Selector>
              </label>
            </section>
            <section className="flex flex-col gap-2">
              <button
                type="button"
                aria-pressed={filtro.revisar}
                onClick={() => ir({ revisar: !filtro.revisar })}
                className={cn(
                  "flex min-h-11 items-center gap-2.5 rounded-xl px-4 text-left text-base shadow-tarjeta transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  filtro.revisar ? "bg-aviso-tinte font-semibold text-aviso" : "bg-card text-foreground",
                )}
              >
                <span aria-hidden className="size-2.5 rounded-full bg-amber-600 dark:bg-amber-400" />
                Tiene algo que revisar
              </button>
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
