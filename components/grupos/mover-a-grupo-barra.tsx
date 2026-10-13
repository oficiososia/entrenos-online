"use client";

/**
 * mover-a-grupo-barra.tsx — La barra que aparece en la lista de atletas al
 * seleccionar uno o varios: «Mover a grupo…» y «Quitar del grupo», con
 * «Deshacer» en el aviso (devuelve a cada atleta a su grupo y excepciones de
 * antes). Un atleta está en UN grupo: moverlo lo saca del anterior.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { FolderInput, Loader2, UserMinus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PuntoDeGrupo } from "@/components/grupos/grupo-chip";
import { deshacerMovimientoAction, moverAtletasAction } from "@/app/(app)/athletes/grupos-actions";

export function MoverAGrupoBarra({
  seleccion,
  grupos,
  algunoConGrupo,
  onLimpiar,
}: {
  seleccion: string[];
  grupos: Array<{ id: string; nombre: string; color: string }>;
  /** ¿Algún seleccionado está en un grupo? (para ofrecer «Quitar del grupo»). */
  algunoConGrupo: boolean;
  onLimpiar: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  function mover(destino: { id: string; nombre: string } | null) {
    const ids = [...seleccion];
    startTransition(async () => {
      const r = await moverAtletasAction(ids, destino?.id ?? null);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const n = r.data.idsMovidos.length;
      const quien = `${n} atleta${n === 1 ? "" : "s"}`;
      const anteriores = r.data.anteriores;
      const movidos = r.data.idsMovidos;
      if (n === 0) {
        toast.info(destino ? `Ya estaban en «${destino.nombre}».` : "No estaban en ningún grupo.");
      } else {
        // D9: lo que les llegó del plan de su grupo anterior se queda como suyo.
        const desvinculados = r.data.desvinculados;
        const description =
          desvinculados > 0
            ? `Sus ${desvinculados} entreno${desvinculados === 1 ? "" : "s"} futuro${desvinculados === 1 ? "" : "s"} del plan de su grupo anterior se quedan como suyos (desvinculados).`
            : undefined;
        toast.success(destino ? `${quien} en «${destino.nombre}»` : `${quien} sin grupo: manda su ficha`, {
          description,
          action: {
            label: "Deshacer",
            onClick: () => {
              void deshacerMovimientoAction(movidos, anteriores).then((d) => {
                if (!d.ok) toast.error(d.error);
                else {
                  toast.success("Deshecho");
                  router.refresh();
                }
              });
            },
          },
        });
      }
      // Entran en un grupo con plan: nada se escribe sin ver qué recibirían.
      if (destino && r.data.planDelDestino && n > 0) {
        const alta = movidos.join(",");
        toast.info(`«${destino.nombre}» tiene plan de temporada`, {
          description: "Mira qué recibirían a su nivel antes de aplicarlo.",
          action: {
            label: "Ver vista previa",
            onClick: () => router.push(`/athletes/grupos/${destino.id}?alta=${encodeURIComponent(alta)}`),
          },
        });
      }
      onLimpiar();
      router.refresh();
    });
  }

  if (seleccion.length === 0) return null;

  return (
    <div
      role="toolbar"
      aria-label="Acciones con los atletas seleccionados"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 shadow-sm"
    >
      <span className="text-sm font-medium">
        {seleccion.length} seleccionado{seleccion.length === 1 ? "" : "s"}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" disabled={isPending || grupos.length === 0} />}>
          {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FolderInput aria-hidden="true" />}
          Mover a grupo
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {grupos.map((g) => (
            <DropdownMenuItem key={g.id} onClick={() => mover(g)}>
              <PuntoDeGrupo color={g.color} />
              {g.nombre}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {algunoConGrupo ? (
        <Button size="sm" variant="outline" onClick={() => mover(null)} disabled={isPending}>
          <UserMinus aria-hidden="true" />
          Quitar del grupo
        </Button>
      ) : null}
      {grupos.length === 0 ? (
        <span className="text-xs text-muted-foreground">Crea antes un grupo arriba.</span>
      ) : null}
      <Button size="sm" variant="ghost" className="ml-auto" onClick={onLimpiar} disabled={isPending}>
        <X aria-hidden="true" />
        Cancelar
      </Button>
    </div>
  );
}
