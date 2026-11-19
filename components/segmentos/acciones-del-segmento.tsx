"use client";

/**
 * LAS ACCIONES DE UN SEGMENTO TUYO, en la cabecera de su ficha
 * (`/athletes/segmentos/[id]`): el ⋯ (cambiar el nombre · buscar otra vez ·
 * archivar o recuperar · borrar) y, si la búsqueda en las salidas de tus
 * atletas se quedó a medias al crearlo, «Seguir buscando».
 *
 * ARCHIVAR: el segmento deja de medirse en las salidas nuevas; sus tiempos se
 * quedan. «Recuperar» lo devuelve y busca lo que pasó por él mientras tanto.
 *
 * LA BÚSQUEDA SOLO LA LANZA UN TOQUE: abrir la ficha no mide nada. Va por
 * tandas (`buscarEnLasSalidas`); al acabar, la página se repinta.
 *
 * Las escrituras son las actions de `app/(app)/athletes/segmentos/actions.ts`.
 * El segmento de un atleta no lleva nada de esto: se ve, no se cambia.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Loader2, MoreHorizontal, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { LIMITES_DE_SEGMENTO } from "@/lib/segmentos/segmento";
import { archivarSegmento, borrarSegmento, buscarEnLasSalidas, renombrarSegmento } from "@/app/(app)/athletes/segmentos/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

/** Tandas seguidas como mucho: 100 × 50 salidas, de sobra; evita un bucle sin fin si algo va mal. */
const TANDAS_MAXIMAS = 100;

export function AccionesDelSegmento({ id, nombre, buscado, archivado }: { id: string; nombre: string; buscado: boolean; archivado: boolean }) {
  const router = useRouter();
  const [renombrando, setRenombrando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [nuevo, setNuevo] = useState(nombre);
  const [error, setError] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [ocupado, empezar] = useTransition();

  const guardarNombre = () =>
    empezar(async () => {
      setError(null);
      const r = await renombrarSegmento({ id, nombre: nuevo });
      if (r.ok) {
        setRenombrando(false);
        router.refresh();
      } else setError(r.motivo);
    });

  const borrar = () =>
    empezar(async () => {
      const r = await borrarSegmento({ id });
      setBorrando(false);
      if (r.ok) {
        toast.success(`Borrado: ${nombre}`);
        router.replace("/athletes/segmentos");
      } else toast.error(r.motivo);
    });

  const archivar = () =>
    empezar(async () => {
      const r = await archivarSegmento({ id, archivar: !archivado });
      if (!r.ok) {
        toast.error(r.motivo);
        return;
      }
      if (archivado) void buscar();
      else {
        toast.success(`Archivado: ${nombre}`);
        router.refresh();
      }
    });

  async function buscar() {
    if (buscando) return;
    setBuscando(true);
    let cursor: string | null = null;
    let encontrados = 0;
    try {
      for (let tanda = 0; tanda < TANDAS_MAXIMAS; tanda++) {
        const r = await buscarEnLasSalidas({ id, cursor });
        if (!r.ok) {
          toast.error(r.motivo);
          return;
        }
        encontrados += r.datos.encontrados;
        if (r.datos.siguiente === null) {
          toast.success(encontrados === 1 ? "1 vez" : `${encontrados} veces`);
          return;
        }
        cursor = r.datos.siguiente;
      }
    } finally {
      setBuscando(false);
      router.refresh();
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      {buscando ? (
        <span role="status" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Buscando en sus salidas
        </span>
      ) : (
        !buscado &&
        !archivado && (
          <Button type="button" variant="outline" className="min-h-11 px-3" onClick={() => void buscar()}>
            <RefreshCw aria-hidden />
            Seguir buscando
          </Button>
        )
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="touch-target foco flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground pointer-coarse:size-11 hover:bg-muted hover:text-foreground"
              aria-label={`Acciones de ${nombre}`}
              disabled={ocupado || buscando}
            />
          }
        >
          {ocupado ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <MoreHorizontal className="size-4" aria-hidden />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-48">
          <DropdownMenuItem
            onClick={() => {
              setNuevo(nombre);
              setError(null);
              setRenombrando(true);
            }}
          >
            <Pencil aria-hidden />
            Cambiar el nombre
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void buscar()}>
            <RefreshCw aria-hidden />
            Buscar otra vez
          </DropdownMenuItem>
          <DropdownMenuItem onClick={archivar}>
            {archivado ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {archivado ? "Recuperar" : "Archivar"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setBorrando(true)}>
            <Trash2 aria-hidden />
            Borrar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={renombrando} onOpenChange={(o) => (!o ? setRenombrando(false) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar el nombre</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              guardarNombre();
            }}
          >
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Nombre
              <Input value={nuevo} maxLength={LIMITES_DE_SEGMENTO.nombreMax} onChange={(e) => setNuevo(e.target.value)} aria-invalid={error ? true : undefined} className="h-11" autoFocus />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setRenombrando(false)} disabled={ocupado}>
                Cancelar
              </Button>
              <Button type="submit" className="min-h-11" disabled={ocupado || nuevo.trim().length === 0}>
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={borrando} onOpenChange={setBorrando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar «{nombre}»?</AlertDialogTitle>
            <AlertDialogDescription>Se borran también los tiempos de todos tus atletas en él.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={borrar}>Borrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
