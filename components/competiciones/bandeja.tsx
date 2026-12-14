"use client";

/**
 * LA BANDEJA de «Competiciones» (MOTOR-UNICO.md §5.1): una tabla densa por
 * pestaña, ordenada por fase y días a la carrera, con buscador que busca en
 * TODAS las pestañas (cada resultado de otra dice en cuál está). Horizontal
 * (≥ 1280): destinatario, carrera, fecha, D-, fase, versión, enmiendas,
 * origen y la acción; vertical (iPad 1024): destinatario y carrera en una
 * celda de dos líneas, sin origen y con versión y enmiendas juntas. Una D-
 * de 7 o menos sin entregar va en rojo, salvo si no se rehace a D-7 (una
 * guía, `sin_d7`: sus días, en neutro). «Generar» de una solicitud lanza el
 * borrador y abre la revisión. (55) Lo que sale solo a su hora, con la hora:
 * «Se entrega a las 14:30». La monta `app/(app)/competiciones/page.tsx`.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { generarAction } from "@/app/(app)/competiciones/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DesplazamientoHorizontal } from "@/components/ui/desplazamiento-horizontal";
import { Input } from "@/components/ui/input";
import type { FilaDeLaBandeja } from "@/lib/preparacion-carrera/motor/queries";
import { estaEnElGrupo, filasDeLaBusqueda, pestanaDe, porEnviarPorCorreo, type GrupoDeLaBandeja } from "@/lib/preparacion-carrera/motor/bandeja";
import { cn } from "@/lib/utils";

import { aplicaLaD7, DESTINATARIO, FASE, GRUPO, fmtDiaCorto, fmtMomento, seEntregaALas, VIA } from "./etiquetas";

function version(f: FilaDeLaBandeja): string {
  if (f.abierta !== null && f.vigente !== null && f.abierta !== f.vigente) return `v${f.abierta}←${f.vigente}`;
  if (f.abierta !== null) return `v${f.abierta}`;
  if (f.vigente !== null) return `v${f.vigente}`;
  return "—";
}

function origen(f: FilaDeLaBandeja): string {
  if (f.origen === "nexo") return "Nexo";
  if (f.origen === "publica") return "Pública";
  return DESTINATARIO[f.destinatario.tipo];
}

/** En rojo solo lo que se rehace a D-7 (una guía, `sin_d7`, no: sus días van en neutro). */
const urgente = (f: FilaDeLaBandeja) =>
  aplicaLaD7(f.tipo, f.d7_modo, f.entregado_at !== null) && f.dias !== null && f.dias >= 0 && f.dias <= 7 && f.fase !== "entregado" && f.fase !== "salio_sola" && f.fase !== "sin_revisar" && f.fase !== "rechazado";

function varianteDeFase(f: FilaDeLaBandeja["fase"]): "default" | "secondary" | "outline" | "destructive" {
  if (f === "error") return "destructive";
  if (f === "d7_por_revisar" || f === "en_revision" || f === "borrador" || f === "sin_revisar" || f === "programada") return "default";
  if (f === "entregado" || f === "salio_sola") return "secondary";
  return "outline";
}

function Accion({ f }: { f: FilaDeLaBandeja }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  if (f.fase === "solicitado") {
    return (
      <Button
        size="lg"
        className="pointer-coarse:min-h-11"
        disabled={pendiente}
        onClick={() =>
          startTransition(async () => {
            const r = await generarAction(f.id, "solicitud");
            if (!r.ok) {
              toast.error(r.error);
              return;
            }
            if (r.datos.aviso) toast.warning(r.datos.aviso);
            router.push(`/competiciones/${f.id}?v=${r.datos.n}`);
          })
        }
      >
        {pendiente ? "Generando…" : "Generar"}
      </Button>
    );
  }
  const texto = porEnviarPorCorreo(f) ? "Enviar ›" : f.fase === "aprobado" ? "Entregar ›" : f.fase === "entregado" || f.fase === "salio_sola" || f.fase === "rechazado" || f.fase === "generando" ? "Ver ›" : "Revisar ›";
  return (
    <Button variant="outline" size="lg" className="pointer-coarse:min-h-11" render={<Link href={`/competiciones/${f.id}`} />}>
      {texto}
    </Button>
  );
}

/** `filas`: TODAS las de la bandeja; la pestaña las filtra (y el buscador, no). */
export function Bandeja({ filas, grupo, hoy }: { filas: FilaDeLaBandeja[]; grupo: GrupoDeLaBandeja; hoy: string }) {
  const [busca, setBusca] = React.useState("");
  const vistas = filasDeLaBusqueda(filas, grupo, busca);
  const entregados = grupo === "entregados";
  return (
    <div className="flex flex-col gap-3">
      <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" aria-label="Buscar" className="h-11 max-w-xs" />
      {/* A 375 px fecha y versión bajan a la celda de la carrera: D-, fase y la
          acción siempre a la vista. Si aun así no cabe, el borde se desvanece. */}
      <DesplazamientoHorizontal className="rounded-lg border border-border">
        <table className="w-full text-sm max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="hidden px-3 py-2 font-medium xl:table-cell">Destinatario</th>
              <th scope="col" className="px-3 py-2 font-medium">
                <span className="xl:hidden">Destinatario · </span>Carrera
              </th>
              <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">Fecha</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">D-</th>
              <th scope="col" className="px-3 py-2 font-medium">Fase</th>
              <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">
                Ver.<span className="xl:hidden"> · ✎</span>
              </th>
              <th scope="col" className="hidden px-3 py-2 font-medium xl:table-cell">✎</th>
              {entregados ? (
                <>
                  <th scope="col" className="px-3 py-2 font-medium">Entregada</th>
                  <th scope="col" className="px-3 py-2 font-medium">Canal</th>
                  <th scope="col" className="px-3 py-2 font-medium">Aprobación</th>
                </>
              ) : (
                <th scope="col" className="hidden px-3 py-2 font-medium xl:table-cell">Origen</th>
              )}
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">Acción</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {vistas.length === 0 ? (
              <tr>
                <td colSpan={entregados ? 11 : 9} className="px-3 py-6 text-center text-muted-foreground">
                  Nada.
                </td>
              </tr>
            ) : (
              vistas.map((f) => (
                <tr key={f.id} className="border-t border-border align-middle">
                  <td className="hidden px-3 py-2 xl:table-cell">{f.destinatario.nombre}</td>
                  <td className="px-3 py-2">
                    <span className="block font-medium xl:hidden">{f.destinatario.nombre}</span>
                    <span className="text-foreground xl:font-medium">{f.carrera.nombre}</span>
                    <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground sm:hidden">
                      {fmtDiaCorto(f.carrera.fecha, hoy)} · {version(f)}
                    </span>
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-2 tabular-nums sm:table-cell">{fmtDiaCorto(f.carrera.fecha, hoy)}</td>
                  <td className={cn("px-3 py-2 text-right font-mono tabular-nums", urgente(f) && "font-semibold text-destructive")}>{f.dias === null ? "—" : f.dias < 0 ? "pasó" : f.dias}</td>
                  <td className="px-3 py-2">
                    <Badge variant={varianteDeFase(f.fase)} data-fase={f.fase}>
                      {f.fase === "programada" && f.entregar_a ? seEntregaALas(f.entregar_a) : FASE[f.fase]}
                    </Badge>
                    {porEnviarPorCorreo(f) ? (
                      <Badge variant="outline" className="ml-1 border-amber-500/60 text-amber-800 dark:text-amber-300">
                        por enviar
                      </Badge>
                    ) : null}
                    {!estaEnElGrupo(f, grupo) ? <span className="mt-0.5 block text-xs text-muted-foreground">en {GRUPO[pestanaDe(f)]}</span> : null}
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-2 font-mono text-xs tabular-nums sm:table-cell">
                    {version(f)}
                    <span className="xl:hidden">
                      {" · "}
                      {f.enmiendas || "—"}
                      {f.conflictos ? ` ⚠${f.conflictos}` : ""}
                    </span>
                  </td>
                  <td className="hidden px-3 py-2 font-mono text-xs tabular-nums xl:table-cell">
                    {f.enmiendas || "—"}
                    {f.conflictos ? <span className="text-destructive"> ⚠{f.conflictos}</span> : null}
                  </td>
                  {entregados ? (
                    <>
                      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums">{fmtMomento(f.entregado_at)}</td>
                      <td className="px-3 py-2 text-xs">{f.canales.map((c) => VIA[c]).join(" · ") || "—"}</td>
                      <td className="px-3 py-2 text-xs">{f.aprobacion === "previa" ? "previa" : f.aprobacion === "manual" ? "manual" : "—"}</td>
                    </>
                  ) : (
                    <td className="hidden px-3 py-2 text-xs text-muted-foreground xl:table-cell">{origen(f)}</td>
                  )}
                  <td className="px-3 py-2 text-right">
                    <Accion f={f} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DesplazamientoHorizontal>
    </div>
  );
}
