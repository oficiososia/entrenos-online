"use client";

/**
 * meta-y-rankings.tsx — la META COMÚN de la semana (barra cooperativa, con la
 * meta del grupo editable: vacía = 85 %) y LOS RANKINGS de la semana en una
 * sola tabla (el entrenador los ve enteros: un atleta por fila, un ranking por
 * columna, «puesto · valor»). En un grupo de menos de 3 con plan la meta no
 * enseña cifras (llegan a `null`): solo si se alcanzó.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FilaMeta, FilaRanking } from "@/lib/grupo-social/contrato";
import { META_POR_DEFECTO_PCT, tablaDeRankings } from "@/lib/grupo-social/comunidad";
import type { Seccion } from "@/lib/grupo-social/comunidad-queries";
import { RANKINGS } from "@/lib/grupo-social/rankings";
import { guardarMetaAction } from "@/app/(app)/athletes/grupos/comunidad-actions";

import { EstadoDeSeccion } from "./estado-de-seccion";

export function MetaDeLaSemana({
  groupId,
  meta: metaInicial,
  fijada: fijadaInicial,
}: {
  groupId: string;
  meta: FilaMeta | null;
  /** La meta que fijó él; `pendiente`/`error` esconde el editor. */
  fijada: Seccion<number | null>;
}) {
  const router = useRouter();
  const [meta, setMeta] = React.useState(metaInicial);
  const [fijada, setFijada] = React.useState(fijadaInicial.estado === "ok" ? fijadaInicial.datos : null);
  const [valor, setValor] = React.useState(fijada == null ? "" : String(fijada));
  const [guardando, setGuardando] = React.useState(false);

  const metaPct = meta?.meta_pct ?? fijada ?? META_POR_DEFECTO_PCT;
  const pct = meta?.pct ?? null;
  const cambiado = valor.trim() !== (fijada == null ? "" : String(fijada));

  async function guardar() {
    setGuardando(true);
    const r = await guardarMetaAction(groupId, valor);
    setGuardando(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    if (!r.datos) {
      router.refresh();
      return;
    }
    setFijada(r.datos.fijada);
    setValor(r.datos.fijada == null ? "" : String(r.datos.fijada));
    if (r.datos.meta) setMeta(r.datos.meta);
    toast.success("Meta guardada");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-3">
        <span className="text-3xl font-bold tabular-nums">{pct == null ? "—" : `${pct} %`}</span>
        <span className="text-sm text-muted-foreground tabular-nums">meta {metaPct} %</span>
        {meta?.alcanzada ? <Badge className="ml-auto">Alcanzada</Badge> : null}
      </div>
      <div
        className="relative h-2 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label="Lo hecho por el grupo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, pct ?? (meta?.alcanzada ? 100 : 0))}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-foreground/60" style={{ left: `${Math.min(100, metaPct)}%` }} aria-hidden="true" />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Hechas</dt>
          <dd className="tabular-nums">{meta?.hechas ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Planificadas</dt>
          <dd className="tabular-nums">{meta?.planificadas ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Con plan</dt>
          <dd className="tabular-nums">{meta?.participantes ?? "—"}</dd>
        </div>
      </dl>
      {fijadaInicial.estado === "ok" ? (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (cambiado) void guardar();
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Meta del grupo (%)
            <Input
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              inputMode="numeric"
              placeholder={String(META_POR_DEFECTO_PCT)}
              className="min-h-11 w-24 tabular-nums"
            />
          </label>
          <Button type="submit" variant="outline" className="min-h-11" disabled={!cambiado || guardando}>
            {guardando ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            Guardar
          </Button>
        </form>
      ) : fijadaInicial.estado === "error" ? (
        <EstadoDeSeccion seccion={fijadaInicial} />
      ) : null}
    </div>
  );
}

export function TablaDeRankings({ filas }: { filas: FilaRanking[] }) {
  const tabla = React.useMemo(() => tablaDeRankings(filas), [filas]);
  if (tabla.length === 0) return <p className="text-sm text-muted-foreground">—</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">Atleta</th>
            {RANKINGS.map((r) => (
              <th key={r.clave} className="py-1.5 pr-3 text-right font-medium whitespace-nowrap">
                {r.nombre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabla.map((f) => (
            <tr key={f.athleteId} className="border-b border-border last:border-0">
              <td className="py-2 pr-3 font-medium whitespace-nowrap">{f.nombre}</td>
              {RANKINGS.map((r) => {
                const c = f.celdas[r.clave];
                return (
                  <td key={r.clave} className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                    {c ? (
                      <>
                        {c.sinSustancia ? null : (
                          <span className={`mr-1.5 ${c.puesto <= 3 ? "font-semibold" : "text-muted-foreground"}`}>{c.puesto}º</span>
                        )}
                        <span className={c.sinSustancia ? "text-muted-foreground" : undefined}>{c.texto}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
