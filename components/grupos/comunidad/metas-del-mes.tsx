"use client";

/**
 * metas-del-mes.tsx — LAS METAS MENSUALES del grupo para el entrenador (spec
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md`): una tabla por meta
 * (hecho contado con tope, objetivo, récord, modo del mes y objetivo a mano) y
 * otra por atleta (referencia congelada, lo real y lo contado, y el botón de
 * sacarlo del mes EN SILENCIO: el atleta no recibe aviso ni ve nada distinto).
 * Él ve las cifras por atleta; el atleta, nunca las de los demás.
 * En móvil las filas se apilan (cada cifra con su etiqueta) para que el ajuste
 * y «Sacar del mes» no queden fuera de pantalla: la tabla de metas es tabla desde
 * md (768) y la de atletas, más ancha, desde lg (1024).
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
import {
  CLAVES_META,
  NOMBRE_DE_META,
  UNIDAD_DE_META,
  formatearMeta,
  nombreDelMes,
  type ClaveMeta,
  type FilaMetaMes,
  type ModoMeta,
} from "@/lib/grupo-social/metas-mes";

const MODOS: { valor: ModoMeta; texto: string }[] = [
  { valor: "auto", texto: "Auto" },
  { valor: "descarga", texto: "Descarga" },
  { valor: "sin_meta", texto: "Sin meta" },
];

const cifra = (clave: ClaveMeta, v: number | null) => (v == null ? "—" : formatearMeta(UNIDAD_DE_META[clave], v));

const CELDA = "md:table-cell md:py-2 md:pr-3";

/** Una cifra de la tabla de metas: en móvil lleva su etiqueta encima (sin cabecera); desde md la pone la cabecera. */
function Cifra({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <td className={`${CELDA} md:text-right md:whitespace-nowrap md:tabular-nums`}>
      <span className="block text-xs text-muted-foreground md:hidden">{etiqueta}</span>
      <span className="tabular-nums">{children}</span>
    </td>
  );
}

/**
 * El ajuste del mes de UNA meta: el modo y el objetivo a mano se EDITAN y se
 * guardan juntos con «Guardar» (o Enter en el campo). Antes el modo se guardaba
 * al cambiar el desplegable, sin confirmar, y el objetivo solo con Enter.
 * Guardar con el campo vacío devuelve el objetivo al automático.
 */
function AjusteDeMeta({
  fila,
  ocupado,
  onGuardar,
}: {
  fila: FilaMetaMes;
  ocupado: boolean;
  onGuardar: (modo: ModoMeta, objetivo: string) => void;
}) {
  const [modo, setModo] = React.useState<ModoMeta>(fila.modo);
  const [objetivo, setObjetivo] = React.useState("");
  const cambiado = modo !== fila.modo || objetivo.trim() !== "";
  const unidad = UNIDAD_DE_META[fila.clave] === "sesiones" ? "ses." : UNIDAD_DE_META[fila.clave];
  const nombre = NOMBRE_DE_META[fila.clave];
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (cambiado && !ocupado) onGuardar(modo, objetivo);
      }}
    >
      <select
        aria-label={`Modo de ${nombre}`}
        className="foco-campo min-h-11 rounded-lg border border-input bg-background px-2 text-sm focus-visible:border-ring"
        value={modo}
        disabled={ocupado}
        onChange={(e) => setModo(e.target.value as ModoMeta)}
      >
        {MODOS.map((m) => (
          <option key={m.valor} value={m.valor}>
            {m.texto}
          </option>
        ))}
      </select>
      <Input
        aria-label={`Objetivo a mano de ${nombre} (${unidad})`}
        className="min-h-11 w-24"
        inputMode="decimal"
        placeholder="auto"
        value={objetivo}
        disabled={ocupado}
        onChange={(e) => setObjetivo(e.target.value)}
      />
      <span className="w-7 text-xs text-muted-foreground">{unidad}</span>
      <Button type="submit" className="min-h-11" disabled={!cambiado || ocupado}>
        Guardar
      </Button>
    </form>
  );
}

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

      <table className="w-full border-collapse text-sm">
        <thead className="hidden md:table-header-group">
          <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">Meta</th>
            <th className="py-1.5 pr-3 text-right font-medium">Hecho</th>
            <th className="py-1.5 pr-3 text-right font-medium">Objetivo</th>
            <th className="py-1.5 pr-3 text-right font-medium">Récord</th>
            <th className="py-1.5 pr-3 font-medium">Ajuste del mes</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave} className="grid grid-cols-3 gap-x-3 gap-y-1 border-b border-border py-3 last:border-0 md:table-row md:py-0">
              <td className={`col-span-3 font-medium md:whitespace-nowrap ${CELDA}`}>
                {NOMBRE_DE_META[f.clave]}
                {f.record_batido ? <Badge className="ml-2">Récord</Badge> : f.alcanzada ? <Badge variant="secondary" className="ml-2">Meta</Badge> : null}
              </td>
              <Cifra etiqueta="Hecho">{cifra(f.clave, f.hecho)}</Cifra>
              <Cifra etiqueta="Objetivo">{cifra(f.clave, f.objetivo)}</Cifra>
              <Cifra etiqueta="Récord">{cifra(f.clave, f.record)}</Cifra>
              <td className={`col-span-3 mt-1 md:mt-0 ${CELDA}`}>
                <AjusteDeMeta
                  key={`${f.clave}-${f.modo}-${f.objetivo}`}
                  fila={f}
                  ocupado={ocupado === f.clave}
                  onGuardar={(modo, objetivo) => aplicar(f.clave, ajustarMetaAction({ groupId, mes, clave: f.clave, modo, objetivo }))}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {atletas.length > 0 ? (
        <div className="relative overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="hidden lg:table-header-group">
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
                const sacar = (
                  <Button
                    type="button"
                    size="sm"
                    variant={fuera ? "default" : "outline"}
                    disabled={ocupado === id}
                    onClick={() => aplicar(id, excluirAtletaAction({ groupId, mes, athleteId: id, excluir: !fuera }))}
                  >
                    {fuera ? "Devolver" : "Sacar del mes"}
                  </Button>
                );
                return (
                  <tr
                    key={id}
                    className={`grid grid-cols-2 gap-x-3 gap-y-2 border-b border-border py-3 last:border-0 lg:table-row lg:py-0 ${fuera || !comparte ? "text-muted-foreground" : ""}`}
                  >
                    <td className={`col-span-2 flex items-center justify-between gap-3 font-medium lg:whitespace-nowrap lg:table-cell lg:py-2 lg:pr-3`}>
                      <span>{nombre}</span>
                      <span className="lg:hidden">{sacar}</span>
                    </td>
                    {claves.map((c) => {
                      const d = suyas.find((x) => x.clave === c);
                      return (
                        <td key={c} className={`lg:table-cell lg:py-2 lg:pr-3 lg:text-right lg:whitespace-nowrap lg:tabular-nums`}>
                          <span className="block text-xs text-muted-foreground lg:hidden">{NOMBRE_DE_META[c]}</span>
                          {d ? (
                            <span className="tabular-nums">
                              <span title="Contado para la meta (con tope)">{cifra(c, d.contado)}</span>
                              <span className="ml-1.5 text-xs text-muted-foreground" title="Lo real del mes · la referencia congelada">
                                real {cifra(c, d.real)} · ref {cifra(c, d.referencia)}
                              </span>
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                    <td className="hidden text-right lg:table-cell lg:py-2">{sacar}</td>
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
