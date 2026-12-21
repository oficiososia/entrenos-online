"use client";

/**
 * grupos-de-la-bandeja.tsx — las filas «Grupos» arriba de la lista de
 * `/mensajes`: una por grupo del entrenador, con su último mensaje y sus no
 * leídos. Mismo aspecto que las filas de atletas (`inbox-list.tsx`).
 * Presentacional.
 */

import { Users } from "lucide-react";

import type { GrupoDeLaBandeja } from "@/lib/grupo-chat/bandeja-queries";
import { cn } from "@/lib/utils";

function cuando(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const ahora = new Date();
  if (d.toDateString() === ahora.toDateString()) return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  if ((ahora.getTime() - d.getTime()) / 86_400_000 < 7) return d.toLocaleDateString("es-ES", { weekday: "short" });
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

export function GruposDeLaBandeja({
  grupos,
  seleccionado,
  onSelect,
}: {
  grupos: readonly GrupoDeLaBandeja[];
  seleccionado: string | null;
  onSelect: (groupId: string) => void;
}) {
  if (grupos.length === 0) return null;
  return (
    <section aria-label="Grupos" className="mb-4 flex flex-col gap-1.5">
      <h2 className="mx-4 text-[13px] text-muted-foreground">Grupos</h2>
      <ul className="flex flex-col overflow-hidden rounded-xl bg-card shadow-tarjeta [&>li+li]:border-t [&>li+li]:border-border/70">
        {grupos.map((g) => {
          const activo = g.groupId === seleccionado;
          return (
            <li key={g.groupId}>
              <button
                type="button"
                onClick={() => onSelect(g.groupId)}
                aria-current={activo ? "true" : undefined}
                className={cn("foco flex min-h-[50px] w-full items-start gap-2 px-4 py-2.5 text-left transition-colors hover:bg-muted/60", activo && "bg-primary/10 hover:bg-primary/10")}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-primary text-primary-foreground" aria-hidden="true">
                  <Users className="size-4" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-sm", g.noLeidos > 0 && "font-semibold")}>{g.nombre}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{cuando(g.ultimo?.creadoEn)}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className={cn("min-w-0 flex-1 truncate text-[13px]", g.noLeidos > 0 ? "text-foreground" : "text-muted-foreground")}>
                      {g.ultimo ? (
                        <>
                          {g.ultimo.autor ? <span className="text-muted-foreground">{g.ultimo.autor}: </span> : null}
                          {g.ultimo.texto}
                        </>
                      ) : (
                        "Sin mensajes"
                      )}
                    </span>
                    {g.noLeidos > 0 ? (
                      <span
                        className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground"
                        aria-label={`${g.noLeidos} sin leer`}
                      >
                        {g.noLeidos}
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <h2 className="px-2.5 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Atletas</h2>
    </section>
  );
}
