"use client";

/**
 * «PREVISIÓN ACTUALIZADA» (la previsión de D-2, `lib/preparacion-carrera/prevision`):
 * en el informe, encima de la revisión, mientras haya una foto pendiente (o
 * abierta para revisar). Dos tablas densas: el tiempo de SU ventana, lo
 * entregado → ahora, y los consejos que cambian. Los botones según el tipo:
 *   · solo el tiempo → «Enviar previsión» (un toque; en la guía o un externo,
 *     «Aprobar previsión»: se entrega como siempre);
 *   · cambia algún consejo → «Aprobar y enviar» y «Revisar»;
 *   · hay algo que no es del tiempo → solo «Revisar» (la versión entera).
 * Y «Descartar». Nada llega a la persona hasta que él pulsa. La monta
 * `prevision-del-informe.tsx` (servidor).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { descartarPrevisionAction, enviarPrevisionAction, revisarPrevisionAction } from "@/app/(app)/competiciones/prevision-actions";
import { Button } from "@/components/ui/button";
import type { EstadoDePrevision, ResumenDeLaPrevision, TipoDePrevision } from "@/lib/preparacion-carrera/prevision/modelo";
import { cn } from "@/lib/utils";

import { CAMBIO_MATERIAL, fmtMomento } from "./etiquetas";
import { deltaDelTiempo, fmtDias, rotuloDelConsejo, TIEMPO, valorDelConsejo, valorDelTiempo } from "./prevision-textos";

export interface DatosDeLaPrevision {
  id: string;
  informeId: string;
  estado: Extract<EstadoDePrevision, "pendiente" | "en_revision">;
  tipo: TipoDePrevision;
  diasAntes: number;
  consultadoAt: string | null;
  resumen: ResumenDeLaPrevision;
  /** La versión abierta con ella (en revisión). */
  versionN: number | null;
  /** ¿Va por Nexo al aprobar (un atleta con la app)? Si no, se aprueba y se entrega como siempre. */
  porNexo: boolean;
}

const PARA_REVISAR = new Set(["prosa_nueva", "conflictos", "rechazos", "carrera_cambio"]);

export function PrevisionActualizada({ datos }: { datos: DatosDeLaPrevision }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const [hecho, setHecho] = React.useState<string | null>(null);
  const r = datos.resumen;
  const v = r.ventana;

  const enviar = () =>
    startTransition(async () => {
      const x = await enviarPrevisionAction(datos.id);
      if (!x.ok) return void toast.error(x.error);
      if (x.datos.estado === "en_revision") {
        toast.error(x.datos.motivo ?? "No se pudo aprobar: revísala.");
        router.push(`/competiciones/${datos.informeId}?v=${x.datos.n}`);
        return;
      }
      if (x.datos.motivo) toast.error(x.datos.motivo);
      else toast.success(datos.porNexo ? `Previsión enviada (v${x.datos.n})` : `Previsión aprobada (v${x.datos.n}): entrégala como siempre`);
      setHecho("aprobada");
      router.refresh();
    });
  const revisar = () =>
    startTransition(async () => {
      const x = await revisarPrevisionAction(datos.id);
      if (!x.ok) return void toast.error(x.error);
      router.push(`/competiciones/${datos.informeId}?v=${x.datos.n}`);
      router.refresh();
    });
  const descartar = () =>
    startTransition(async () => {
      const x = await descartarPrevisionAction(datos.id);
      if (!x.ok) return void toast.error(x.error);
      toast.success("Previsión descartada");
      setHecho("descartada");
      router.refresh();
    });

  if (hecho) return null;
  const enRevision = datos.estado === "en_revision";
  const primario = datos.tipo === "solo_tiempo" ? (datos.porNexo ? "Enviar previsión" : "Aprobar previsión") : datos.porNexo ? "Aprobar y enviar" : "Aprobar";
  const revisarMotivos = r.motivos.filter((m) => PARA_REVISAR.has(m));

  return (
    <section
      aria-labelledby="t-prevision"
      data-bloque="prevision-actualizada"
      data-tipo={datos.tipo}
      className="mb-3 flex flex-col gap-2 rounded-lg border border-sky-500/50 bg-sky-50/60 px-3 py-3 dark:bg-sky-950/20"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 id="t-prevision" className="text-base font-semibold">
          Previsión actualizada
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {fmtDias(datos.diasAntes)} · {fmtMomento(datos.consultadoAt)}
          {v ? ` · ${v.salida}–${v.llegada}${v.oleada !== null ? ` · oleada ${v.oleada}` : ""}` : " · toda la carrera"}
        </span>
      </div>

      <div className="grid max-w-4xl gap-x-8 gap-y-3 md:grid-cols-2">
        <table className="w-full text-sm tabular-nums" aria-label="El tiempo">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1 pr-2 font-medium">
                Tiempo
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">
                {r.origen_antes === "prevision" ? "Entregado" : "Típico"}
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">
                Ahora
              </th>
              <th scope="col" className="w-12 py-1 text-right font-medium">
                <span className="sr-only">Diferencia</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {r.filas.map((f) => (
              <tr key={f.clave} className={cn("border-t border-border", f.cambia && "font-semibold")} data-cambia={f.cambia || undefined}>
                <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                  {TIEMPO[f.clave].rotulo} <span className="text-xs text-muted-foreground">{TIEMPO[f.clave].unidad}</span>
                </th>
                <td className="py-1.5 pr-2 text-right text-muted-foreground">{valorDelTiempo(f, "antes")}</td>
                <td className="py-1.5 pr-2 text-right">{valorDelTiempo(f, "ahora")}</td>
                <td className={cn("py-1.5 text-right text-xs", f.cambia ? "text-sky-700 dark:text-sky-300" : "text-muted-foreground")}>{deltaDelTiempo(f)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="w-full self-start text-sm" aria-label="Los consejos">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1 pr-2 font-medium">
                Consejo
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-medium">
                Entregado
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Ahora
              </th>
            </tr>
          </thead>
          <tbody>
            {r.consejos.every((c) => c.menor) ? (
              <tr className="border-t border-border">
                <td colSpan={3} className="py-1.5 text-muted-foreground">
                  Ninguno cambia
                </td>
              </tr>
            ) : null}
            {r.consejos.map((c, i) => (
              <tr key={`${c.clave}-${c.aviso ?? i}`} className={cn("border-t border-border", c.menor ? "text-muted-foreground" : "font-semibold")} data-menor={c.menor || undefined}>
                <th scope="row" className={cn("py-1.5 pr-2 text-left", c.menor ? "font-normal" : "font-semibold")}>
                  {rotuloDelConsejo(c)}
                </th>
                <td className="py-1.5 pr-2 text-right font-normal text-muted-foreground tabular-nums">{valorDelConsejo(c, "antes")}</td>
                <td className="py-1.5 text-right tabular-nums">{valorDelConsejo(c, "ahora")}</td>
              </tr>
            ))}
            {revisarMotivos.length > 0 ? (
              <tr className="border-t border-border">
                <th scope="row" className="py-1.5 pr-2 text-left font-semibold text-amber-800 dark:text-amber-300">
                  Revisar
                </th>
                <td colSpan={2} className="py-1.5 text-right text-amber-800 dark:text-amber-300">
                  {revisarMotivos.map((m) => CAMBIO_MATERIAL[m]).join(" · ")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        {enRevision && datos.versionN !== null ? (
          <Button size="lg" className="min-h-11" render={<Link href={`/competiciones/${datos.informeId}?v=${datos.versionN}`} />}>
            Abrir v{datos.versionN}
          </Button>
        ) : (
          <>
            {datos.tipo !== "revisar" ? (
              <Button size="lg" className="min-h-11" disabled={pendiente} onClick={enviar}>
                {pendiente ? "Un momento…" : primario}
              </Button>
            ) : null}
            {datos.tipo !== "solo_tiempo" ? (
              <Button variant={datos.tipo === "revisar" ? "default" : "outline"} size="lg" className="min-h-11" disabled={pendiente} onClick={revisar}>
                Revisar
              </Button>
            ) : null}
          </>
        )}
        <Button variant="ghost" size="lg" className="min-h-11" disabled={pendiente} onClick={descartar}>
          Descartar
        </Button>
      </div>
    </section>
  );
}
