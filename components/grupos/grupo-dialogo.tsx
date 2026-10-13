"use client";

/**
 * grupo-dialogo.tsx — Crear o editar (nombre + color) un grupo de atletas.
 * Lo usan la sección de grupos de la vista de atletas y la ficha del grupo.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { COLORES_DE_GRUPO, ETIQUETA_COLOR, PUNTO_COLOR, colorSeguro } from "@/lib/grupos/colores";
import { NOMBRE_GRUPO_MAX } from "@/lib/grupos/grupos";
import { actualizarGrupoAction, crearGrupoAction } from "@/app/(app)/athletes/grupos-actions";

export function GrupoDialogo({
  abierto,
  onCerrar,
  grupo,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Con grupo: editar. Sin grupo: crear. */
  grupo?: { id: string; nombre: string; color: string } | null;
}) {
  const router = useRouter();
  const [nombre, setNombre] = React.useState(grupo?.nombre ?? "");
  const [color, setColor] = React.useState<string>(colorSeguro(grupo?.color ?? "azul"));
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const [ultimoAbierto, setUltimoAbierto] = React.useState(abierto);
  if (abierto !== ultimoAbierto) {
    setUltimoAbierto(abierto);
    if (abierto) {
      setNombre(grupo?.nombre ?? "");
      setColor(colorSeguro(grupo?.color ?? "azul"));
      setError(null);
    }
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = grupo
        ? await actualizarGrupoAction(grupo.id, { nombre, color })
        : await crearGrupoAction({ nombre, color });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success(grupo ? "Grupo guardado" : `Grupo «${nombre.trim()}» creado`);
      onCerrar();
      router.refresh();
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{grupo ? "Editar grupo" : "Nuevo grupo"}</DialogTitle>
          <DialogDescription>
            El grupo decide el ciclo de recuperación, las carreras y los días y horas de referencia; sus atletas lo
            heredan salvo excepción.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grupo-nombre">Nombre</Label>
            <Input
              id="grupo-nombre"
              value={nombre}
              maxLength={NOMBRE_GRUPO_MAX}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="p. ej. Grupo Ironman 2027"
              disabled={isPending}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Color</span>
            <div role="radiogroup" aria-label="Color del grupo" className="flex flex-wrap gap-2">
              {COLORES_DE_GRUPO.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={ETIQUETA_COLOR[c]}
                  title={ETIQUETA_COLOR[c]}
                  onClick={() => setColor(c)}
                  disabled={isPending}
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-full border outline-none pointer-coarse:size-11 focus-visible:ring-2 focus-visible:ring-ring",
                    color === c ? "border-foreground" : "border-transparent",
                  )}
                >
                  <span className={cn("size-4 rounded-full", PUNTO_COLOR[c])} />
                </button>
              ))}
            </div>
          </div>
          {error ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {grupo ? "Guardar" : "Crear grupo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
