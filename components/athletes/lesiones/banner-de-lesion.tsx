"use client";

/**
 * banner-de-lesion.tsx — EL BANNER DE LESIÓN en la ficha y en el calendario
 * del atleta (gestión de lesiones L4, propuesta §6 y §7.2): sus lesiones
 * vigentes con su etapa, «Revisar N» (lo ya puesto que su lesión cambiaría),
 * «Devolver N» (lo que sigue adaptado tras el alta) y los avisos de dolor que
 * apuntó en su app, con «Visto». Por lesión, el resumen semanal de su dolor
 * (`resumen-de-dolor.ts`) y, si él dijo «Me he recuperado» en Nexo,
 * «Confirmar alta» / «Aún no» (decisión del 12-nov: confirmar NO devuelve lo
 * adaptado; queda en «Devolver»). Sin lesiones ni nada pendiente, no pinta
 * nada. Nada se escribe sin su clic, y lo que se enseña lo recalcula el
 * servidor al escribir (`lo-ya-puesto-queries.ts`). iPad: 44 px, sin hover.
 */

import * as React from "react";
import { HeartPulse, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { FilaPorLesion } from "@/components/athletes/lesiones/fila-por-lesion";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  aplicarRevisionAction,
  aunNoRecuperadoAction,
  confirmarRecuperacionAction,
  devolverAction,
  leerLoYaPuestoAction,
  marcarDolorVistoAction,
} from "@/app/(app)/athletes/[id]/lo-ya-puesto-actions";
import type { LoYaPuesto } from "@/lib/athletes/lesiones/lo-ya-puesto-queries";
import type { DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import { formatShortDate } from "@/lib/periodization/utils";
import { cn } from "@/lib/utils";

export function BannerDeLesion({ athleteId, className }: { athleteId: string; className?: string }) {
  const router = useRouter();
  const [datos, setDatos] = React.useState<LoYaPuesto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [recarga, setRecarga] = React.useState(0);
  const [abierto, setAbierto] = React.useState<"revisar" | "devolver" | null>(null);
  const [respondiendo, startRespuesta] = React.useTransition();

  React.useEffect(() => {
    let vivo = true;
    leerLoYaPuestoAction({ athleteId })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setDatos(r.data);
          setError(null);
        } else setError(r.error);
      })
      .catch(() => vivo && setError("No he podido leer sus lesiones."));
    return () => {
      vivo = false;
    };
  }, [athleteId, recarga]);

  if (error) {
    return (
      <Aviso tono="error" rol="alert" compacto className={className} titulo="No se pudieron leer sus lesiones">
        {error}
      </Aviso>
    );
  }
  if (!datos) return null;
  const nada = datos.lesiones.length === 0 && datos.revisar.length === 0 && datos.devolver.length === 0 && datos.dolor.length === 0;
  if (nada) return null;

  const alCerrar = (hecho: boolean) => {
    setAbierto(null);
    if (hecho) {
      setRecarga((n) => n + 1);
      router.refresh();
    }
  };

  return (
    <section aria-label="Lesión" className={cn("flex flex-col gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2", className)} data-banner-lesion>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <HeartPulse className="size-4 text-rose-600" aria-hidden="true" />
        {datos.lesiones.map((l) => (
          <span key={l.id} className="rounded bg-rose-500/15 px-1.5 py-0.5 text-xs font-medium text-rose-900 dark:text-rose-100">
            {l.zona}
            {l.etapa ? ` · ${l.etapa}` : ""}
          </span>
        ))}
        <span className="ml-auto flex flex-wrap gap-1.5">
          {datos.revisar.length > 0 ? (
            <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" onClick={() => setAbierto("revisar")}>
              Revisar {datos.revisar.length}
            </Button>
          ) : null}
          {datos.devolver.length > 0 ? (
            <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" onClick={() => setAbierto("devolver")}>
              Devolver {datos.devolver.length}
            </Button>
          ) : null}
        </span>
      </div>
      {datos.devolver.length > 0 ? (
        <p className="text-xs text-muted-foreground">Alta dada · {datos.devolver.length} siguen adaptadas: ajústalas a mano</p>
      ) : null}
      {datos.lesiones.some((l) => l.recuperacionPedidaEn || l.resumen) ? (
        <ul aria-label="Recuperación y semana" className="flex flex-col gap-1">
          {datos.lesiones.map((l) =>
            l.recuperacionPedidaEn || l.resumen ? (
              <li key={l.id} className="flex flex-col gap-1 text-xs">
                {l.resumen ? (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5" data-resumen-dolor>
                    <span className="font-medium">Dolor · {l.zona}</span>
                    <span className="font-mono tabular-nums text-muted-foreground">{l.resumen.rango}</span>
                    {l.resumen.datos.map((d) => (
                      <span key={d} className={cn("tabular-nums", l.resumen?.tendencia === "sube" && d.startsWith("sube") && "font-medium text-rose-700 dark:text-rose-300")}>
                        {d}
                      </span>
                    ))}
                  </span>
                ) : null}
                {l.recuperacionPedidaEn ? (
                  <span className="flex flex-wrap items-center gap-2 rounded bg-emerald-500/10 px-2 py-1 text-emerald-900 dark:text-emerald-100" data-recuperacion-pedida>
                    <span className="font-medium">Dice que se ha recuperado · {l.zona}</span>
                    <span className="font-mono tabular-nums">{formatShortDate(l.recuperacionPedidaEn.slice(0, 10))}</span>
                    <span className="ml-auto flex gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="pointer-coarse:min-h-11"
                        disabled={respondiendo}
                        onClick={() =>
                          startRespuesta(async () => {
                            const r = await aunNoRecuperadoAction({ athleteId, injuryId: l.id });
                            if (!r.ok) return void toast.error(r.error);
                            setRecarga((n) => n + 1);
                          })
                        }
                      >
                        Aún no
                      </Button>
                      <Button
                        size="sm"
                        className="pointer-coarse:min-h-11"
                        disabled={respondiendo}
                        onClick={() =>
                          startRespuesta(async () => {
                            const r = await confirmarRecuperacionAction({ athleteId, injuryId: l.id });
                            if (!r.ok) return void toast.error(r.error);
                            // Título y detalle por separado, y la acción que el texto pedía:
                            // «Revisar» abre «Devolver» (lo que sigue adaptado).
                            toast.success("Alta dada", {
                              description: "Lo adaptado sigue activo hasta que lo devuelvas.",
                              action: { label: "Revisar", onClick: () => setAbierto("devolver") },
                            });
                            setRecarga((n) => n + 1);
                            router.refresh();
                          })
                        }
                      >
                        {respondiendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                        Confirmar alta
                      </Button>
                    </span>
                  </span>
                ) : null}
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
      {datos.dolor.length > 0 ? (
        <ul aria-label="Dolor" className="flex flex-col gap-1">
          {datos.dolor.map((a) => (
            <li key={a.reporteId} className="flex flex-wrap items-center gap-2 rounded bg-amber-500/10 px-2 py-1 text-xs text-amber-900 dark:text-amber-100">
              <span className="font-mono tabular-nums">{formatShortDate(a.fecha)}</span>
              <span className="font-medium">{a.texto}</span>
              <span>{a.retroceso}</span>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto pointer-coarse:min-h-11"
                onClick={() =>
                  void marcarDolorVistoAction({ athleteId, reporteId: a.reporteId }).then((r) => {
                    if (!r.ok) toast.error(r.error);
                    else setRecarga((n) => n + 1);
                  })
                }
              >
                Visto
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {abierto === "revisar" ? <DialogoRevisar athleteId={athleteId} inicial={datos} onCerrar={alCerrar} /> : null}
      {abierto === "devolver" ? <DialogoDevolver athleteId={athleteId} filas={datos.devolver} onCerrar={alCerrar} /> : null}
    </section>
  );
}

/** «Revisar»: lo ya puesto que su lesión cambiaría, fila a fila. */
function DialogoRevisar({ athleteId, inicial, onCerrar }: { athleteId: string; inicial: LoYaPuesto; onCerrar: (hecho: boolean) => void }) {
  const [porLesion, setPorLesion] = React.useState<Record<string, DecisionPorLesion>>({});
  const [filas, setFilas] = React.useState(inicial.revisar);
  const [pendiente, startTransition] = React.useTransition();
  const firma = JSON.stringify(porLesion);

  React.useEffect(() => {
    if (firma === "{}") return;
    let vivo = true;
    leerLoYaPuestoAction({ athleteId, porLesion: JSON.parse(firma) as Record<string, DecisionPorLesion> }).then((r) => {
      if (vivo && r.ok) setFilas(r.data.revisar);
    });
    return () => {
      vivo = false;
    };
  }, [athleteId, firma]);

  const porDecidir = filas.filter((f) => f.vista.decision == null).length;
  const seEscriben = filas.length - porDecidir;

  return (
    <Dialog open onOpenChange={(o) => !o && !pendiente && onCerrar(false)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Revisar</DialogTitle>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-1.5 overflow-y-auto">
          {filas.map((f) => (
            <FilaPorLesion
              key={f.assignmentId}
              v={f.vista}
              fecha={formatShortDate(f.fecha)}
              original={f.original}
              etiquetaOriginal="Ahora"
              etiquetaSinAdaptar="Dejar como está"
              deshabilitado={pendiente}
              onDecidir={(d) => setPorLesion((x) => ({ ...x, [f.assignmentId]: d }))}
            />
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => onCerrar(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button
            className="pointer-coarse:min-h-11"
            disabled={pendiente || seEscriben === 0}
            onClick={() =>
              startTransition(async () => {
                const r = await aplicarRevisionAction({ athleteId, porLesion });
                if (!r.ok) return void toast.error(r.error);
                const { cambiadas, quitadas, dejadas } = r.data;
                const plural = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;
                toast.success(
                  `${plural(cambiadas, "cambiada", "cambiadas")} · ${plural(quitadas, "quitada", "quitadas")} · ${plural(dejadas, "como estaba", "como estaban")}`,
                );
                onCerrar(true);
              })
            }
          >
            {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Aplicar {seEscriben}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** «Devolver»: lo que sigue adaptado tras el alta, fila a fila (todas marcadas al abrir). */
function DialogoDevolver({ athleteId, filas, onCerrar }: { athleteId: string; filas: LoYaPuesto["devolver"]; onCerrar: (hecho: boolean) => void }) {
  const [elegidas, setElegidas] = React.useState<ReadonlySet<string>>(() => new Set(filas.map((f) => f.ajusteId)));
  const [pendiente, startTransition] = React.useTransition();
  const alternar = (id: string) =>
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && !pendiente && onCerrar(false)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Devolver</DialogTitle>
        </DialogHeader>
        <ul className="flex max-h-[60vh] flex-col gap-1.5 overflow-y-auto">
          {filas.map((f) => {
            const si = elegidas.has(f.ajusteId);
            return (
              <li key={f.ajusteId} className="flex flex-col gap-1 rounded-md border border-border px-2 py-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono tabular-nums text-muted-foreground">{formatShortDate(f.fecha)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="text-muted-foreground line-through">{f.ahora ?? "—"}</span>
                    {" → "}
                    <span className="font-medium">{f.antes ?? "Lo del grupo"}</span>
                  </span>
                  <Button size="sm" variant={si ? "default" : "outline"} aria-pressed={si} className="pointer-coarse:min-h-11" onClick={() => alternar(f.ajusteId)} disabled={pendiente}>
                    {si ? "Devolver" : "Dejar"}
                  </Button>
                </div>
                <p className="text-muted-foreground">{f.porque}</p>
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => onCerrar(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button
            className="pointer-coarse:min-h-11"
            disabled={pendiente || elegidas.size === 0}
            onClick={() =>
              startTransition(async () => {
                const r = await devolverAction({ athleteId, ajustes: [...elegidas] });
                if (!r.ok) return void toast.error(r.error);
                if (r.data.errores.length > 0) toast.error(r.data.errores.join(" · "));
                toast.success(`${r.data.devueltas} devueltas`);
                onCerrar(true);
              })
            }
          >
            {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Devolver {elegidas.size}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
