"use client";

/**
 * feed.tsx — EL FEED del grupo tal como lo ven sus atletas (`grupo_feed` con
 * `p_group_id`: solo lo de quien comparte), en tabla densa: día, franja,
 * atleta, qué, tiempo, distancia, aplausos y comentarios. Tocar los
 * comentarios abre debajo la fila con la lista, la moderación y la caja para
 * comentar (`comentarios.tsx`). «Más» pide la página siguiente por
 * `cursor_feed`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { FilaFeed } from "@/lib/grupo-social/contrato";
import {
  etiquetaDeDeporte,
  formatearDistancia,
  formatearDuracion,
  queDelItem,
} from "@/lib/grupo-social/comunidad";
import type { PaginaDelFeed } from "@/lib/grupo-social/comunidad-queries";
import { formatShortDate } from "@/lib/periodization/utils";
import { cargarFeedAction } from "@/app/(app)/athletes/grupos/comunidad-actions";

import { Comentarios } from "./comentarios";

const clave = (f: Pick<FilaFeed, "item_tipo" | "item_id">) => `${f.item_tipo}:${f.item_id}`;

export function Feed({ groupId, inicial }: { groupId: string; inicial: PaginaDelFeed }) {
  const [filas, setFilas] = React.useState(inicial.filas);
  const [siguiente, setSiguiente] = React.useState(inicial.siguiente);
  const [cargando, setCargando] = React.useState(false);
  const [abierto, setAbierto] = React.useState<string | null>(null);

  async function mas() {
    if (!siguiente || cargando) return;
    setCargando(true);
    const s = await cargarFeedAction(groupId, siguiente);
    setCargando(false);
    if (s.estado !== "ok") {
      toast.error(s.estado === "error" ? s.mensaje : "Pendiente de activar");
      return;
    }
    setFilas((prev) => {
      const ya = new Set(prev.map(clave));
      return [...prev, ...s.datos.filas.filter((f) => !ya.has(clave(f)))];
    });
    setSiguiente(s.datos.siguiente);
  }

  function contar(k: string, n: number) {
    setFilas((prev) => prev.map((f) => (clave(f) === k ? { ...f, n_comentarios: n } : f)));
  }

  if (filas.length === 0) return <p className="text-sm text-muted-foreground">—</p>;

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
              <th className="py-1.5 pr-3 font-medium">Día</th>
              <th className="py-1.5 pr-3 font-medium">Franja</th>
              <th className="py-1.5 pr-3 font-medium">Atleta</th>
              <th className="py-1.5 pr-3 font-medium">Qué</th>
              <th className="py-1.5 pr-3 text-right font-medium">Tiempo</th>
              <th className="py-1.5 pr-3 text-right font-medium">Distancia</th>
              <th className="py-1.5 pr-3 text-right font-medium" aria-label="Aplausos">
                👏
              </th>
              <th className="py-1.5 text-right font-medium" aria-label="Comentarios">
                💬
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const k = clave(f);
              const insignia = f.item_tipo === "insignia";
              return (
                <React.Fragment key={k}>
                  <tr className="border-b border-border align-middle">
                    <td className="py-1 pr-3 font-mono text-xs whitespace-nowrap tabular-nums">{formatShortDate(f.dia)}</td>
                    <td className="py-1 pr-3 text-xs whitespace-nowrap text-muted-foreground">{f.franja ?? "—"}</td>
                    <td className="py-1 pr-3 font-medium whitespace-nowrap">{f.nombre}</td>
                    <td className="py-1 pr-3">
                      {insignia ? "🏅 " : null}
                      {queDelItem(f)}
                      {!insignia && f.titulo && etiquetaDeDeporte(f.deporte) ? (
                        <span className="ml-1 text-xs text-muted-foreground">· {etiquetaDeDeporte(f.deporte)}</span>
                      ) : null}
                    </td>
                    <td className="py-1 pr-3 text-right whitespace-nowrap tabular-nums">{formatearDuracion(f.duracion_s) ?? "—"}</td>
                    <td className="py-1 pr-3 text-right whitespace-nowrap tabular-nums">
                      {formatearDistancia(f.deporte, f.distancia_m) ?? "—"}
                    </td>
                    <td className="py-1 pr-3 text-right tabular-nums">{f.n_aplausos}</td>
                    <td className="py-1 text-right">
                      <Button
                        type="button"
                        variant={abierto === k ? "secondary" : "ghost"}
                        className="min-h-11 min-w-11 tabular-nums"
                        aria-expanded={abierto === k}
                        aria-label={`Comentarios de ${f.nombre}: ${f.n_comentarios}`}
                        onClick={() => setAbierto((a) => (a === k ? null : k))}
                      >
                        {f.n_comentarios}
                      </Button>
                    </td>
                  </tr>
                  {abierto === k ? (
                    <tr className="border-b border-border bg-muted/30">
                      <td colSpan={8} className="px-2">
                        <Comentarios
                          tipo={f.item_tipo}
                          itemId={f.item_id}
                          tituloItem={queDelItem(f)}
                          alCambiar={(n) => contar(k, n)}
                        />
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {siguiente ? (
        <Button type="button" variant="outline" className="min-h-11 self-center" onClick={mas} disabled={cargando}>
          {cargando ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          Más
        </Button>
      ) : null}
    </div>
  );
}
