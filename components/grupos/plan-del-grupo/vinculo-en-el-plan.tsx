"use client";

/**
 * vinculo-en-el-plan.tsx — LO DEL GRUPO en el plan de UN atleta, a la vista
 * (D3 + «que se vea»):
 *   · `VinculoDelGrupoAviso` — la franja encima de las semanas: de qué grupo
 *     recibe el plan, cada cambio tuyo con lo que tenía el grupo («Cambiado
 *     para Luis: el grupo tenía Series Z5 el martes → ahora Rodaje Z2»), las
 *     lápidas (lo que quitaste, que ya no tiene tarjeta), los conflictos y lo
 *     que hay que revisar (días movidos con su porqué). Cada uno con su botón:
 *     «Volver a lo del grupo», «Mantener tu cambio», «Visto».
 *   · `MarcaDelGrupoEnTarjeta` — la línea corta en la tarjeta de la sesión:
 *     «Del grupo», «Cambiado por ti», «Conflicto», «Revisar día».
 *
 * Todo visible sin pasar el ratón (iPad). Lo montan
 * `app/(app)/periodization/[id]/page.tsx` y `assignment-card.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CornerUpLeft, Loader2, Users } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { GrupoChip } from "@/components/grupos/grupo-chip";
import { cn } from "@/lib/utils";
import { formatLongDate } from "@/lib/periodization/utils";
import type { MarcaDelGrupo, VinculoDelPlan } from "@/lib/grupos/plan-del-grupo-queries";
import {
  mantenerElMioAction,
  marcarRevisadoAction,
  volverALoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

type Activo = Extract<VinculoDelPlan, { estado: "activo" }>;

export function VinculoDelGrupoAviso({ vinculo }: { vinculo: Activo }) {
  const conflictos = vinculo.cambios.filter((c) => c.conflicto).length;
  const abierto = conflictos > 0 || vinculo.revisar.length > 0;
  const nCambios = vinculo.cambios.length;

  return (
    <section
      aria-label="Plan del grupo"
      className={cn(
        "rounded-lg border px-3 py-2.5 text-sm",
        conflictos > 0 ? "border-amber-500/50 bg-amber-500/5" : "border-border bg-muted/30",
      )}
    >
      <details open={abierto} className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 [&::-webkit-details-marker]:hidden">
          <Users className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="font-medium">Recibe el plan del grupo</span>
          <GrupoChip nombre={vinculo.grupo.nombre} color={vinculo.grupo.color} />
          <span className="text-muted-foreground">
            · {nCambios === 0 ? "sin cambios tuyos" : `${nCambios} cambio${nCambios === 1 ? "" : "s"} tuyo${nCambios === 1 ? "" : "s"}`}
            {conflictos > 0 ? ` · ${conflictos} por decidir` : ""}
            {vinculo.revisar.length > 0 ? ` · ${vinculo.revisar.length} para revisar` : ""}
          </span>
          <span className="ml-auto text-xs text-muted-foreground group-open:hidden">Ver</span>
        </summary>

        <div className="mt-2 flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            Lo que cambies a mano en este atleta se queda aquí registrado y «Aplicar» en el grupo no lo vuelve a pisar.
          </p>
          {vinculo.cambios.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {vinculo.cambios.map((c) => (
                <FilaDeCambio key={c.slotId} athleteId={vinculo.athleteId} cambio={c} />
              ))}
            </ul>
          ) : null}
          {vinculo.revisar.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Para revisar</h3>
              <ul className="flex flex-col gap-1.5">
                {vinculo.revisar.map((r) => (
                  <FilaParaRevisar key={r.assignmentId} {...r} />
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>
    </section>
  );
}

function FilaDeCambio({
  athleteId,
  cambio,
}: {
  athleteId: string;
  cambio: Activo["cambios"][number];
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();

  function volver() {
    startTransition(async () => {
      const r = await volverALoDelGrupoAction(athleteId, cambio.slotId);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(r.data.hecho);
        router.refresh();
      }
    });
  }
  function mantener() {
    startTransition(async () => {
      const r = await mantenerElMioAction(athleteId, cambio.slotId);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success("Se queda tu cambio.");
        router.refresh();
      }
    });
  }

  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-md border bg-background px-2.5 py-2",
        cambio.conflicto ? "border-amber-500/50" : "border-border",
      )}
    >
      {cambio.conflicto ? (
        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
          <AlertTriangle className="size-3" aria-hidden="true" />
          El grupo lo cambió después
        </span>
      ) : null}
      <span className="min-w-0 flex-1 text-sm">{cambio.frase}</span>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={volver} disabled={pendiente}>
          {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CornerUpLeft aria-hidden="true" />}
          Volver a lo del grupo
        </Button>
        {cambio.conflicto ? (
          <Button size="sm" variant="ghost" onClick={mantener} disabled={pendiente}>
            Mantener tu cambio
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function FilaParaRevisar({ assignmentId, fecha, aviso }: { assignmentId: string; fecha: string; aviso: string }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border border-sky-500/40 bg-background px-2.5 py-2">
      <span className="text-xs font-medium text-sky-800 dark:text-sky-200">{formatLongDate(fecha)}</span>
      <span className="min-w-0 flex-1 text-sm">{aviso}</span>
      <Button
        size="sm"
        variant="ghost"
        disabled={pendiente}
        onClick={() =>
          startTransition(async () => {
            const r = await marcarRevisadoAction(assignmentId);
            if (!r.ok) toast.error(r.error);
            else router.refresh();
          })
        }
      >
        Visto
      </Button>
    </li>
  );
}

/** La línea corta de la tarjeta. */
export function MarcaDelGrupoEnTarjeta({ marca }: { marca: MarcaDelGrupo | undefined }) {
  if (!marca) return null;
  const texto =
    marca.estado === "conflicto" ? "Conflicto con el grupo" : marca.estado === "cambiado" ? "Cambiado por ti" : "Del grupo";
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded px-1 py-px text-[10px] font-medium",
          marca.estado === "conflicto"
            ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
            : marca.estado === "cambiado"
              ? "bg-violet-500/15 text-violet-800 dark:text-violet-200"
              : "bg-muted text-muted-foreground",
        )}
      >
        <Users className="size-2.5" aria-hidden="true" />
        {texto}
      </span>
      {marca.aviso ? (
        <span className="rounded bg-sky-500/15 px-1 py-px text-[10px] font-medium text-sky-800 dark:text-sky-200">
          Revisar
        </span>
      ) : null}
    </span>
  );
}
