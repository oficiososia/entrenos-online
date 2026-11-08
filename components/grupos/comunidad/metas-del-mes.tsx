"use client";

/**
 * metas-del-mes.tsx — LAS METAS MENSUALES del grupo para el entrenador (spec
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md`): una tabla por meta
 * (hecho contado con tope, objetivo, récord, modo del mes y objetivo a mano) y
 * otra por atleta (referencia congelada, lo real y lo contado, y el botón de
 * sacarlo del mes EN SILENCIO: el atleta no recibe aviso ni ve nada distinto).
 * Él ve las cifras por atleta; el atleta, nunca las de los demás.
 *
 * Los datos los lee el servidor (`leerMetasDelGrupo`); las escrituras son las
 * actions de `app/(app)/athletes/grupos/metas-mes-actions.ts`, que devuelven
 * las metas releídas.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ajustarMetaAction, excluirAtletaAction, type ResultadoMetas } from "@/app/(app)/athletes/grupos/metas-mes-actions";
import { MIGRACION_METAS_MES, type MetasDelGrupo } from "@/lib/grupo-social/metas-mes-queries";
import type { Seccion } from "@/lib/grupo-social/comunidad-queries";
import { CLAVES_META, NOMBRE_DE_META, UNIDAD_DE_META, formatearMeta, nombreDelMes, type ClaveMeta, type ModoMeta } from "@/lib/grupo-social/metas-mes";

const MODOS: { valor: ModoMeta; texto: string }[] = [
  { valor: "auto", texto: "Auto" },
  { valor: "descarga", texto: "Descarga" },
  { valor: "sin_meta", texto: "Sin meta" },
];

const cifra = (clave: ClaveMeta, v: number | null) => (v == null ? "—" : formatearMeta(UNIDAD_DE_META[clave], v));

export function MetasDelMes({ groupId, metas: inicial }: { groupId: string; metas: Seccion<MetasDelGrupo> }) {
  const router = useRouter();
  const [datos, setDatos] = React.useState(inicial.estado === "ok" ? inicial.datos : null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  if (inicial.estado === "pendiente") {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Pendiente de activar · <code className="font-mono text-xs">{MIGRACION_METAS_MES}</code>
      </p>
    );
  }
  if (inicial.estado === "error" || !datos) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {inicial.estado === "error" ? inicial.mensaje : "No se pudieron cargar las metas."}
      </p>
    );
  }

  const { mes, filas, detalle } = datos;

  async function aplicar(clave: string, r: Promise<ResultadoMetas>) {
    setOcupado(clave);
    const res = await r;
    setOcupado(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if (!res.datos) {
      router.refresh();
      return;
    }
    setDatos(res.datos);
    toast.success("Guardado");
  }

  const atletas = [...new Map(detalle.map((d) => [d.athlete_id, d.nombre])).entries()];
  const claves = CLAVES_META.filter((c) => filas.some((f) => f.clave === c));

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm font-medium capitalize">{nombreDelMes(mes)}</p>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
              <th className="py-1.5 pr-3 font-medium">Meta</th>
              <th className="py-1.5 pr-3 text-right font-medium">Hecho</th>
              <th className="py-1.5 pr-3 text-right font-medium">Objetivo</th>
              <th className="py-1.5 pr-3 text-right font-medium">Récord</th>
              <th className="py-1.5 pr-3 font-medium">Modo</th>
              <th className="py-1.5 font-medium">A mano</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave} className="border-b border-border last:border-0">
                <td className="py-2 pr-3 font-medium whitespace-nowrap">
                  {NOMBRE_DE_META[f.clave]}
                  {f.record_batido ? <Badge className="ml-2">Récord</Badge> : f.alcanzada ? <Badge variant="secondary" className="ml-2">Meta</Badge> : null}
                </td>
                <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{cifra(f.clave, f.hecho)}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{cifra(f.clave, f.objetivo)}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{cifra(f.clave, f.record)}</td>
                <td className="py-2 pr-3">
                  <select
                    aria-label={`Modo de ${NOMBRE_DE_META[f.clave]}`}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                    value={f.modo}
                    disabled={ocupado === f.clave}
                    onChange={(e) =>
                      aplicar(f.clave, ajustarMetaAction({ groupId, mes, clave: f.clave, modo: e.target.value as ModoMeta, objetivo: "" }))
                    }
                  >
                    {MODOS.map((m) => (
                      <option key={m.valor} value={m.valor}>
                        {m.texto}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2">
                  <Input
                    key={`${f.clave}-${f.objetivo}`}
                    aria-label={`Objetivo a mano de ${NOMBRE_DE_META[f.clave]}`}
                    className="h-8 w-24"
                    inputMode="decimal"
                    placeholder="auto"
                    defaultValue=""
                    disabled={ocupado === f.clave}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      const objetivo = e.currentTarget.value;
                      aplicar(f.clave, ajustarMetaAction({ groupId, mes, clave: f.clave, modo: f.modo, objetivo }));
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {atletas.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="py-1.5 pr-3 font-medium">Atleta</th>
                {claves.map((c) => (
                  <th key={c} className="py-1.5 pr-3 text-right font-medium whitespace-nowrap">
                    {NOMBRE_DE_META[c]}
                  </th>
                ))}
                <th className="py-1.5 font-medium" />
              </tr>
            </thead>
            <tbody>
              {atletas.map(([id, nombre]) => {
                const suyas = detalle.filter((d) => d.athlete_id === id);
                const fuera = suyas.some((d) => d.excluida);
                const comparte = suyas.every((d) => d.comparte);
                return (
                  <tr key={id} className={`border-b border-border last:border-0 ${fuera || !comparte ? "text-muted-foreground" : ""}`}>
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">{nombre}</td>
                    {claves.map((c) => {
                      const d = suyas.find((x) => x.clave === c);
                      return (
                        <td key={c} className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">
                          {d ? (
                            <>
                              {cifra(c, d.contado)}
                              <span className="ml-1.5 text-xs text-muted-foreground">
                                {cifra(c, d.real)} · ref {cifra(c, d.referencia)}
                              </span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant={fuera ? "default" : "outline"}
                        disabled={ocupado === id}
                        onClick={() => aplicar(id, excluirAtletaAction({ groupId, mes, athleteId: id, excluir: !fuera }))}
                      >
                        {fuera ? "Devolver" : "Sacar del mes"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
