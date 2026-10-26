"use client";

/**
 * herencia-nota.tsx — La línea que se pinta junto a un campo HEREDADO en la
 * ficha del atleta: «En grupo Élite: manda el grupo (3+1)», con el botón para
 * fijar una excepción para ese atleta (o quitarla y volver a lo del grupo).
 * La frase la escribe `fraseDeHerencia` (lib/grupos/quien-manda.ts): nada
 * oculto, el origen siempre a la vista.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Undo2, UserCog } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PuntoDeGrupo } from "@/components/grupos/grupo-chip";
import { fijarExcepcionAction } from "@/app/(app)/athletes/grupos-actions";
import type { OrigenHerencia } from "@/lib/grupos/quien-manda";

export function HerenciaNota({
  athleteId,
  grupo,
  campo,
  origen,
  frase,
  className,
  textoExcepcion = "Fijar excepción para este atleta",
  textoVolver = "Volver a lo del grupo",
}: {
  athleteId: string;
  grupo: { id: string; nombre: string; color: string };
  /** Campo de excepción (`CAMPOS_DE_EXCEPCION`). Sin él, solo informa. */
  campo?: "ciclo" | "diasHoras";
  origen: OrigenHerencia;
  frase: string;
  className?: string;
  /** Texto del botón de excepción (por defecto, «Fijar excepción para este atleta»). */
  textoExcepcion?: string;
  /** Texto del botón para quitarla (por defecto, «Volver a lo del grupo»). */
  textoVolver?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  function cambiar(valor: boolean) {
    if (!campo) return;
    startTransition(async () => {
      const r = await fijarExcepcionAction(athleteId, campo, valor, grupo.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(valor ? "Excepción fijada: manda su ficha" : `Vuelve a mandar el grupo «${grupo.nombre}»`, {
        action: {
          label: "Deshacer",
          onClick: () => {
            void fijarExcepcionAction(athleteId, campo, !valor, grupo.id).then((d) => {
              if (!d.ok) toast.error(d.error);
              else router.refresh();
            });
          },
        },
      });
      router.refresh();
    });
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2 py-1 text-[11px]",
        origen === "grupo"
          ? "border-sky-500/30 bg-sky-500/5"
          : origen === "excepcion"
            ? "border-amber-500/30 bg-amber-500/5"
            : "border-border bg-muted/30",
        className,
      )}
    >
      <span className="text-foreground">
        <PuntoDeGrupo color={grupo.color} className="mr-1.5 align-middle" />
        <Link href={`/athletes/grupos/${grupo.id}`} className="underline-offset-2 touch-target hover:underline">
          {frase}
        </Link>
      </span>
      {campo && origen === "grupo" ? (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="h-6 px-1.5 text-[11px] pointer-coarse:h-11"
          onClick={() => cambiar(true)}
          disabled={isPending}
          data-ayuda={campo === "diasHoras" ? "ficha-excepcion-dias-horas" : undefined}
        >
          {isPending ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <UserCog aria-hidden="true" />}
          {textoExcepcion}
        </Button>
      ) : null}
      {campo && origen === "excepcion" ? (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="h-6 px-1.5 text-[11px] pointer-coarse:h-11"
          onClick={() => cambiar(false)}
          disabled={isPending}
        >
          {isPending ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <Undo2 aria-hidden="true" />}
          {textoVolver}
        </Button>
      ) : null}
    </div>
  );
}
