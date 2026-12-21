"use client";

/**
 * grupos-seccion.tsx — La sección de GRUPOS de la vista de atletas, siempre a
 * la vista (no plegada): los grupos del entrenador con su color, cuántos
 * atletas tienen y lo que deciden; crear, renombrar, recolorear y borrar.
 * Tocar la tarjeta de un grupo abre su FICHA (`/athletes/grupos/<id>`); el
 * filtro de la lista por grupo (`?grupo=<id>` o `?grupo=ninguno`) queda como
 * acción secundaria visible dentro de la tarjeta, y «Todos los atletas» lo quita.
 *
 * Sin la migración de grupos, dice «pendiente de activar» y no ofrece nada que
 * escriba: la lista de atletas sigue igual.
 */

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ListFilter, MoreHorizontal, Pencil, Plus, Trash2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { FILTRO_SIN_GRUPO, textoBorrarGrupo, textoCiclo, textoDias, textoHoras } from "@/lib/grupos/grupos";
import { textoDelRango } from "@/lib/periodization/horas-del-bloque";
import type { GrupoResumen } from "@/lib/grupos/grupos-queries";
import { borrarGrupoAction } from "@/app/(app)/athletes/grupos-actions";
import { PuntoDeGrupo } from "@/components/grupos/grupo-chip";
import { GrupoDialogo } from "@/components/grupos/grupo-dialogo";

export type EstadoSeccionGrupos =
  | { estado: "activo"; grupos: GrupoResumen[]; sinGrupo: number }
  | { estado: "pendiente" }
  | { estado: "error"; mensaje: string };

export function GruposSeccion({
  datos,
  filtro,
}: {
  datos: EstadoSeccionGrupos;
  /** Grupo por el que se filtra la lista (`?grupo=`), o null. */
  filtro: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [creando, setCreando] = React.useState(false);
  const [editando, setEditando] = React.useState<GrupoResumen | null>(null);
  const [borrando, setBorrando] = React.useState<GrupoResumen | null>(null);
  const [isPending, startTransition] = React.useTransition();

  function hrefFiltro(valor: string | null): string {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (valor) params.set("grupo", valor);
    else params.delete("grupo");
    const q = params.toString();
    return q ? `${pathname}?${q}` : pathname;
  }

  function confirmarBorrado() {
    if (!borrando) return;
    const g = borrando;
    startTransition(async () => {
      const r = await borrarGrupoAction(g.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(
        `Grupo «${g.nombre}» borrado` +
          (r.data.atletas > 0 ? ` · ${r.data.atletas} atleta${r.data.atletas === 1 ? "" : "s"} sin grupo` : ""),
      );
      setBorrando(null);
      if (filtro === g.id) router.push(hrefFiltro(null));
      else router.refresh();
    });
  }

  return (
    <section aria-labelledby="grupos-titulo" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="grupos-titulo" className="text-sm font-semibold text-foreground">
          Grupos
        </h2>
        {datos.estado === "activo" ? (
          <Button size="sm" variant="outline" onClick={() => setCreando(true)}>
            <Plus aria-hidden="true" />
            Nuevo grupo
          </Button>
        ) : null}
      </div>

      {datos.estado === "pendiente" ? (
        <div
          role="status"
          className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-3 py-2.5 text-xs text-foreground"
        >
          <p className="font-medium">Grupos · pendiente de activar</p>
          <p className="mt-0.5 text-muted-foreground">
            Falta la migración <code className="font-mono">20261012400000_grupos_de_atletas</code>.
          </p>
        </div>
      ) : datos.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-xs">
          <p className="font-medium text-destructive">No se pudieron leer los grupos</p>
          <p className="mt-0.5 text-muted-foreground">
            No significa que no tengas: no se pudo confirmar. Recarga la página para reintentar.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-tarjeta">
          <li>
            <Link
              href={hrefFiltro(null)}
              aria-current={filtro == null ? "true" : undefined}
              className={cn(
                "flex min-h-11 flex-wrap items-baseline gap-x-3 px-3 py-2 text-sm transition-colors hover:bg-muted/40",
                filtro == null && "bg-muted/50",
              )}
            >
              <span className="font-medium">Todos los atletas</span>
              <span className="text-xs text-muted-foreground">
                {datos.grupos.length} grupo{datos.grupos.length === 1 ? "" : "s"} · {datos.sinGrupo} sin grupo
              </span>
            </Link>
          </li>
          {datos.grupos.map((g) => {
            const activo = filtro === g.id;
            return (
              <li key={g.id}>
                {/*
                  Tocar la tarjeta abre la FICHA del grupo (petición del entrenador,
                  14-oct). Enlace superpuesto: el `::after` del enlace principal
                  cubre la tarjeta entera, y las acciones secundarias (filtrar la
                  lista y el menú ⋯) son HERMANAS por encima (`relative z-10`), no
                  hijas — nada de enlaces anidados.
                */}
                <div
                  data-grupo-tarjeta={g.id}
                  data-ayuda="grupo-tarjeta"
                  className={cn(
                    "relative flex min-h-11 items-center gap-2 px-3 py-1 transition-colors",
                    activo ? "bg-muted/50" : "hover:bg-muted/30",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Link
                      href={`/athletes/grupos/${g.id}`}
                      title={`Abrir la ficha de ${g.nombre}`}
                      className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                        <PuntoDeGrupo color={g.color} />
                        <span className="truncate">{g.nombre}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {g.miembros.length} atleta{g.miembros.length === 1 ? "" : "s"} · ciclo{" "}
                        <span className="font-mono tabular-nums">{textoCiclo(g.recovery_cycle_weeks)}</span>
                      </span>
                      {g.available_days || g.weekly_hours_target != null ? (
                        <span className="text-xs text-muted-foreground">
                          Ref.: {textoDias(g.available_days)} · {textoHoras(g.weekly_hours_target)}
                          {g.min_weekly_hours != null || g.max_weekly_hours != null
                            ? ` · ${textoDelRango(g.min_weekly_hours, g.max_weekly_hours)}`
                            : null}
                        </span>
                      ) : null}
                    </Link>
                  </div>
                  {/* Filtrar la lista: pastilla pequeña ANTES del ⋯ (que queda al
                      final de la fila), para que no compitan por el mismo sitio. */}
                  <Link
                    href={hrefFiltro(activo ? null : g.id)}
                    aria-current={activo ? "true" : undefined}
                    aria-label={activo ? `Filtrando por ${g.nombre}: quitar el filtro` : `Filtrar la lista por ${g.nombre}`}
                    className={cn(
                      "relative z-10 inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors foco pointer-coarse:h-11 pointer-coarse:px-3",
                      activo
                        ? "bg-primary text-primary-foreground hover:bg-primary/90"
                        : "bg-secondary text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <ListFilter aria-hidden="true" className="size-3.5" />
                    {activo ? (
                      <>
                        Filtrando
                        <X aria-hidden="true" className="size-3.5" />
                      </>
                    ) : (
                      "Filtrar"
                    )}
                  </Link>
                  <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="relative z-10 pointer-coarse:size-11"
                            aria-label={`Acciones del grupo ${g.nombre}`}
                          />
                        }
                      >
                        <MoreHorizontal aria-hidden="true" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditando(g)}>
                          <Pencil aria-hidden="true" />
                          Renombrar o cambiar color
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => setBorrando(g)}>
                          <Trash2 aria-hidden="true" />
                          Borrar grupo
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                </div>
              </li>
            );
          })}
          {datos.sinGrupo > 0 && datos.grupos.length > 0 ? (
            <li>
              <Link
                href={hrefFiltro(filtro === FILTRO_SIN_GRUPO ? null : FILTRO_SIN_GRUPO)}
                aria-current={filtro === FILTRO_SIN_GRUPO ? "true" : undefined}
                className={cn(
                  "flex min-h-11 flex-wrap items-baseline gap-x-3 px-3 py-2 text-sm transition-colors hover:bg-muted/40",
                  filtro === FILTRO_SIN_GRUPO && "bg-muted/50",
                )}
              >
                <span className="font-medium">Sin grupo</span>
                <span className="text-xs text-muted-foreground">
                  {datos.sinGrupo} atleta{datos.sinGrupo === 1 ? "" : "s"} · manda su ficha
                </span>
              </Link>
            </li>
          ) : null}
        </ul>
      )}

      {datos.estado === "activo" && datos.grupos.length === 0 ? (
        <p className="text-xs text-muted-foreground">Sin grupos</p>
      ) : null}

      <GrupoDialogo abierto={creando} onCerrar={() => setCreando(false)} />
      <GrupoDialogo abierto={editando != null} onCerrar={() => setEditando(null)} grupo={editando} />

      <Dialog open={borrando != null} onOpenChange={(o) => (!o ? setBorrando(null) : undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Borrar grupo</DialogTitle>
            <DialogDescription>
              {borrando ? textoBorrarGrupo(borrando.nombre, borrando.miembros.length) : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBorrando(null)} disabled={isPending}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={confirmarBorrado} disabled={isPending}>
              {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              Borrar grupo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
