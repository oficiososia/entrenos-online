"use client";

/**
 * duplicar-semana-del-grupo.tsx — «Duplicar» en la cabecera de la semana del
 * GRUPO: los huecos de esta semana, tal cual, a las N semanas siguientes del
 * plan. Antes de escribir enseña, semana a semana, lo que va a pasar
 * (`previsualizarDuplicadoDeHuecosAction`: la misma cuenta que la escritura).
 * Una semana que ya tiene huecos tuyos se salta salvo que actives «Sustituir»
 * (la segunda confirmación, con cuántos se quitan); lo que ya pasó no se toca.
 * Lo hecho se deshace desde el aviso. La regla vive en
 * `lib/grupos/duplicar-huecos.ts`; esto solo la enseña y la pide.
 */

import * as React from "react";
import { Copy, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { DestinoDelDuplicado, PlanDeDuplicado } from "@/lib/grupos/duplicar-huecos";
import {
  deshacerDuplicadoDeHuecosAction,
  duplicarHuecosAction,
  previsualizarDuplicadoDeHuecosAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

/** Tope de semanas de una vez (`MAX_SEMANAS_DUPLICAR`, el mismo que el núcleo). */
const MAX = 12;

export function DuplicarSemanaDelGrupo({
  grupoId,
  planId,
  semana,
  huecos,
  semanasDespues,
}: {
  grupoId: string;
  planId: string;
  semana: { id: string; numero: number; weekStart: string };
  /** Huecos de la semana (sin ninguno no hay qué duplicar). */
  huecos: number;
  /** Cuántas semanas tiene el plan después de esta. */
  semanasDespues: number;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [cuantas, setCuantas] = React.useState(1);
  const [sustituir, setSustituir] = React.useState(false);
  const [pendiente, startTransition] = React.useTransition();
  const tope = Math.min(MAX, semanasDespues);
  const clave = `${cuantas}|${sustituir ? "s" : "-"}`;

  const [previa, setPrevia] = React.useState<{ clave: string; plan: PlanDeDuplicado | null; error: string | null } | null>(null);

  React.useEffect(() => {
    if (!abierto || tope < 1) return;
    let vivo = true;
    previsualizarDuplicadoDeHuecosAction({ planId, origenId: semana.id, cuantas, sustituir })
      .then((r) => {
        if (vivo) setPrevia({ clave, plan: r.ok ? r.data : null, error: r.ok ? null : r.error });
      })
      .catch(() => {
        if (vivo) setPrevia({ clave, plan: null, error: "No he podido calcular lo que va a pasar." });
      });
    return () => {
      vivo = false;
    };
  }, [abierto, tope, planId, semana.id, cuantas, sustituir, clave]);

  const vigente = previa?.clave === clave ? previa : null;
  const plan = vigente?.plan ?? null;
  const ocupadas = plan?.destinos.filter((d) => d.estado === "ocupada" || d.estado === "sustituir") ?? [];
  const yaTienen = ocupadas.reduce((n, d) => n + d.yaTiene, 0);

  function duplicar() {
    if (!plan || plan.crea === 0 || pendiente) return;
    startTransition(async () => {
      const r = await duplicarHuecosAction(grupoId, { planId, origenId: semana.id, cuantas, sustituir });
      if (!r.ok) {
        toast.error(r.error);
        router.refresh();
        return;
      }
      const { creados, quitados, plan: hecho } = r.data;
      const semanas = hecho.destinos.filter((d) => d.nuevos.length > 0).length;
      toast.success(`${creados.length} hueco${creados.length === 1 ? "" : "s"} en ${semanas} semana${semanas === 1 ? "" : "s"}`, {
        description: quitados.length > 0 ? `${quitados.length} sustituido${quitados.length === 1 ? "" : "s"} · pendiente de aplicar` : "Pendiente de aplicar",
        duration: 15_000,
        action: {
          label: "Deshacer",
          onClick: () =>
            void deshacerDuplicadoDeHuecosAction(grupoId, { planId, creados, quitados }).then((d) => {
              if (!d.ok) toast.error(d.error);
              router.refresh();
            }),
        },
      });
      setAbierto(false);
      setSustituir(false);
      setCuantas(1);
      router.refresh();
    });
  }

  if (tope < 1) return null;

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!pendiente ? setAbierto(o) : undefined)}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="h-6 w-fit gap-1 px-1.5 text-xs" disabled={huecos === 0} aria-label="Duplicar semana">
            <Copy className="size-3" aria-hidden="true" />
            Duplicar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Sem {semana.numero} · {huecos} hueco{huecos === 1 ? "" : "s"} · {formatShortDate(semana.weekStart)}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
          <div role="group" aria-label="Semanas siguientes" className="flex flex-wrap gap-1.5">
            {Array.from({ length: tope }, (_, i) => i + 1).map((n) => (
              <Button
                key={n}
                size="sm"
                variant={cuantas === n ? "default" : "outline"}
                className="min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                onClick={() => setCuantas(n)}
                aria-pressed={cuantas === n}
                disabled={pendiente}
              >
                {n}
              </Button>
            ))}
          </div>

          {ocupadas.length > 0 || sustituir ? (
            <label className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 px-2.5 py-2 text-xs pointer-coarse:min-h-11">
              <span className="font-medium text-foreground">
                Sustituir {yaTienen} hueco{yaTienen === 1 ? "" : "s"} en {ocupadas.length} semana{ocupadas.length === 1 ? "" : "s"}
              </span>
              <Switch checked={sustituir} onCheckedChange={setSustituir} size="sm" disabled={pendiente} aria-label="Sustituir lo que ya hay" />
            </label>
          ) : null}

          {vigente == null ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : vigente.error ? (
            <p role="alert" className="text-xs text-destructive">
              {vigente.error}
            </p>
          ) : plan ? (
            <ul className="flex flex-col gap-1" aria-label="Vista previa">
              {plan.destinos.map((d) => (
                <FilaDeDestino key={d.microcycleId} d={d} />
              ))}
            </ul>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => setAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button className="pointer-coarse:min-h-11" onClick={duplicar} disabled={pendiente || !plan || plan.crea === 0}>
            {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {plan && plan.quita > 0 ? `Duplicar y sustituir ${plan.quita}` : "Duplicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ESTADO: Record<DestinoDelDuplicado["estado"], string> = {
  copiar: "",
  ocupada: "ya tiene",
  sustituir: "sustituye",
  pasada: "pasada",
};

function FilaDeDestino({ d }: { d: DestinoDelDuplicado }) {
  return (
    <li
      data-destino={d.estado}
      className={cn(
        "flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs",
        d.estado === "copiar" || d.estado === "sustituir" ? "border-border" : "border-dashed border-border text-muted-foreground",
        d.estado === "sustituir" && "border-destructive/40",
      )}
    >
      <span className="font-mono tabular-nums">{formatShortDate(d.weekStart)}</span>
      {d.estado === "copiar" ? null : (
        <span>
          {ESTADO[d.estado]}
          {d.estado === "ocupada" || d.estado === "sustituir" ? ` ${d.aQuitar.length > 0 ? d.aQuitar.length : d.yaTiene}` : ""}
        </span>
      )}
      {d.nuevos.length > 0 ? <span className="ml-auto font-mono tabular-nums text-foreground">+{d.nuevos.length}</span> : null}
    </li>
  );
}
