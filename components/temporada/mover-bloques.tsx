"use client";

/**
 * mover-bloques.tsx — «MOVER LOS BLOQUES N SEMANAS» (decisión 11, fase 8;
 * mockup «Se mueve la carrera A»): la vista previa de `planDeMover` en un
 * diálogo — los bloques ahora y propuestos, cuántas semanas se mueven, cuáles
 * se respetan por tener rastro humano, cuáles ya pasaron y lo que impide
 * mover — y sus dos salidas: «Mover» y «Dejarlos donde están». Lo monta
 * `ancla-de-la-temporada.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { formatShortDate } from "@/lib/periodization/utils";
import { frasesDeSemanas, type PlanDeMover } from "@/lib/temporada/ancla";
import { dejarBloquesDondeEstanAction, moverBloquesAction } from "@/app/(app)/temporada/ancla-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const semanasDe = (inicio: string, fin: string) =>
  Math.max(1, Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / (7 * 86_400_000)));

const tramo = (r: { inicio: string; fin: string }) => `${formatShortDate(r.inicio)} – ${formatShortDate(r.fin)} · ${semanasDe(r.inicio, r.fin)} sem`;

export function MoverBloques({
  abierto,
  onCerrar,
  planId,
  semanas,
  carrera,
  vista,
}: {
  abierto: boolean;
  onCerrar: () => void;
  planId: string;
  semanas: number;
  carrera: { nombre: string; de: string; a: string };
  vista: PlanDeMover;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const [haciendo, setHaciendo] = React.useState<"mover" | "dejar" | null>(null);

  function hacer(que: "mover" | "dejar") {
    setHaciendo(que);
    startTransition(async () => {
      const r = que === "mover" ? await moverBloquesAction(planId, semanas) : await dejarBloquesDondeEstanAction(planId);
      setHaciendo(null);
      if (!r.ok) return void toast.error(r.error);
      toast.success(que === "mover" ? `Bloques movidos ${frasesDeSemanas(semanas)}` : "Los bloques se quedan donde están");
      onCerrar();
      router.refresh();
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => (o ? undefined : onCerrar())}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {carrera.nombre} pasa del {formatShortDate(carrera.de)} al {formatShortDate(carrera.a)}
          </DialogTitle>
          <DialogDescription>Mover los bloques {frasesDeSemanas(semanas)}.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto text-sm">
          {vista.bloques.length > 0 ? (
            <table className="w-full">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">Bloque</th>
                  <th className="py-1 font-normal">Ahora</th>
                  <th className="py-1 font-normal">Propuesto</th>
                </tr>
              </thead>
              <tbody>
                {vista.bloques.map((b) => (
                  <tr key={b.id} className="border-t border-border">
                    <td className="py-1.5 font-medium">{b.nombre}</td>
                    <td className="py-1.5 tabular-nums text-muted-foreground">{tramo(b.antes)}</td>
                    <td className="py-1.5 tabular-nums">{tramo(b.despues)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">Se mueven</dt>
            <dd className="tabular-nums">{vista.mover.length} semanas</dd>
            {vista.conRastro.length > 0 ? (
              <>
                <dt className="text-muted-foreground">Se respetan</dt>
                <dd>
                  {vista.conRastro.length} con sesiones hechas o cambios a mano: {vista.conRastro.map((s) => formatShortDate(s.lunes)).join(", ")}
                </dd>
              </>
            ) : null}
            {vista.pasadas.length > 0 ? (
              <>
                <dt className="text-muted-foreground">Ya pasadas</dt>
                <dd className="tabular-nums">{vista.pasadas.length} semanas, no cambian</dd>
              </>
            ) : null}
            {vista.quitadas.length > 0 ? (
              <>
                <dt className="text-muted-foreground">Se quitan</dt>
                <dd>
                  {vista.quitadas.length} vacías que quedarían antes de hoy: {vista.quitadas.map((s) => formatShortDate(s.lunes)).join(", ")}
                </dd>
              </>
            ) : null}
            {vista.nuevas.length > 0 ? (
              <>
                <dt className="text-muted-foreground">Semanas nuevas</dt>
                <dd className="tabular-nums">{vista.nuevas.length} vacías, para rellenar</dd>
              </>
            ) : null}
          </dl>
          {vista.choques.length > 0 ? (
            <ul role="alert" className="flex flex-col gap-1 rounded-xl border border-destructive/40 bg-destructive/5 p-2.5 text-destructive">
              {vista.choques.map((c) => (
                <li key={c}>{c}</li>
              ))}
              <li className="text-muted-foreground">Muévelos a mano en «Editar bloques».</li>
            </ul>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={() => hacer("dejar")}>
            {haciendo === "dejar" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Dejarlos donde están
          </Button>
          <Button className="min-h-11" disabled={pendiente || !vista.puedeMover} onClick={() => hacer("mover")}>
            {haciendo === "mover" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Mover
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
