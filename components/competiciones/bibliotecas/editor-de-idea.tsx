"use client";

/**
 * UNA IDEA de un momento (PLAN-INTEGRACION-PABLO §4 A5): combina raciones. Cada ración sale de
 * la propia biblioteca, de USDA (`buscarAlimentosAction`, por el nombre en español o en
 * inglés) o «según etiqueta» (escrita a mano copiando el envase). Nunca un producto del
 * catálogo (decisión 6 del dueño). Los gramos los calcula el código (`gramosDeLaRacion`); la
 * primera ración es la que el motor ajusta a los gramos de la fila. Todo con botones (iPad:
 * nada solo al pasar el ratón). Lo abre `editor-de-biblioteca.tsx` (montado con su `key`: el
 * estado nace de `inicial` cada vez que se abre).
 */
import * as React from "react";
import { ArrowUp, Plus, Search, X } from "lucide-react";

import { buscarAlimentosAction } from "@/app/(app)/competiciones/hidratos/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TOPES, type AlimentoDeLaBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import { cn } from "@/lib/utils";

import { gramosDeLaRacion, nombreCorto, racionDeUsda, racionSegunEtiqueta, type AlimentoDeReferencia, type DatosDeLaEtiqueta } from "./modelo-del-editor";

type Origen = "biblioteca" | "usda" | "etiqueta";
const ORIGENES: ReadonlyArray<{ clave: Origen; etiqueta: string }> = [
  { clave: "biblioteca", etiqueta: "De la biblioteca" },
  { clave: "usda", etiqueta: "USDA" },
  { clave: "etiqueta", etiqueta: "Según etiqueta" },
];

const SELECT = "foco min-h-11 rounded-lg border border-border bg-background px-2 text-sm";
const num = "px-2 py-1 text-right align-middle tabular-nums whitespace-nowrap";

export interface IdeaEditada {
  idea: string[];
  /** Las raciones nuevas (de USDA o según etiqueta) que hay que añadir a la biblioteca. */
  nuevas: AlimentoDeLaBiblioteca[];
}

export function EditorDeIdea({
  abierta,
  titulo,
  inicial,
  alimentos,
  onCerrar,
  onGuardar,
}: {
  abierta: boolean;
  titulo: string;
  inicial: string[];
  alimentos: readonly AlimentoDeLaBiblioteca[];
  onCerrar: () => void;
  onGuardar: (r: IdeaEditada) => void;
}) {
  const [idea, setIdea] = React.useState<string[]>(inicial);
  const [nuevas, setNuevas] = React.useState<AlimentoDeLaBiblioteca[]>([]);
  const [origen, setOrigen] = React.useState<Origen>("biblioteca");
  const [deLaBiblioteca, setDeLaBiblioteca] = React.useState("");
  const [q, setQ] = React.useState("");
  const [resultados, setResultados] = React.useState<AlimentoDeReferencia[] | null>(null);
  const [errorDeBusqueda, setErrorDeBusqueda] = React.useState<string | null>(null);
  const [buscando, empezar] = React.useTransition();
  const [etiqueta, setEtiqueta] = React.useState<{ nombre: string; h: string; unidad: DatosDeLaEtiqueta["unidad"]; g: string }>({ nombre: "", h: "", unidad: "g", g: "" });

  const todas = React.useMemo(() => [...alimentos, ...nuevas], [alimentos, nuevas]);
  const de = (c: string) => todas.find((a) => a.clave === c);
  const llena = idea.length >= TOPES.alimentos_por_idea;
  const total = idea.reduce<number | null>((s, c) => {
    const a = de(c);
    const g = a ? gramosDeLaRacion(a) : null;
    return s === null || g === null ? null : s + g;
  }, 0);

  const poner = (a: AlimentoDeLaBiblioteca, nueva: boolean) => {
    if (llena || idea.includes(a.clave)) return;
    if (nueva) setNuevas((n) => [...n, a]);
    setIdea((i) => [...i, a.clave]);
  };
  const quitar = (c: string) => {
    setIdea((i) => i.filter((x) => x !== c));
    setNuevas((n) => n.filter((a) => a.clave !== c));
  };
  const subir = (j: number) => setIdea((i) => (j <= 0 ? i : [...i.slice(0, j - 1), i[j]!, i[j - 1]!, ...i.slice(j + 1)]));

  const buscar = () => {
    setErrorDeBusqueda(null);
    empezar(async () => {
      const r = await buscarAlimentosAction(q);
      if (!r.ok) {
        setResultados(null);
        setErrorDeBusqueda(r.sinActivar ? "Los alimentos de USDA están sin activar en la base." : "No se pudo buscar. Inténtalo de nuevo.");
        return;
      }
      setResultados(r.alimentos);
    });
  };

  const hEtiqueta = Number(etiqueta.h.replace(",", "."));
  const gEtiqueta = Number(etiqueta.g.replace(",", "."));
  const etiquetaValida =
    etiqueta.nombre.trim().length > 0 && Number.isFinite(hEtiqueta) && hEtiqueta > 0 && hEtiqueta <= 100 && (etiqueta.unidad !== "pieza" || (Number.isFinite(gEtiqueta) && gEtiqueta > 0));

  const libres = todas.filter((a) => !idea.includes(a.clave));

  return (
    <Dialog open={abierta} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
        </DialogHeader>

        <div className="relative overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm" aria-label="Raciones de la idea">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-1.5 text-left font-medium">Ración</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Hidratos</th>
                <th scope="col" className="w-24 px-1 py-1.5">
                  <span className="sr-only">Orden y quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {idea.length === 0 ? (
                <tr className="border-t border-border">
                  <td colSpan={3} className="px-2 py-2 text-muted-foreground">
                    Sin raciones.
                  </td>
                </tr>
              ) : (
                idea.map((c, j) => {
                  const a = de(c);
                  const g = a ? gramosDeLaRacion(a) : null;
                  return (
                    <tr key={c} className="border-t border-border">
                      <td className="px-2 py-1 align-middle">
                        {a ? nombreCorto(a) : c}
                        {j === 0 && idea.length > 1 ? <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">se ajusta</span> : null}
                      </td>
                      <td className={num}>{g === null ? "—" : `≈ ${g} g`}</td>
                      <td className="px-1 py-0.5 text-right whitespace-nowrap">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Subir ${a ? nombreCorto(a) : c}`} disabled={j === 0} onClick={() => subir(j)}>
                          <ArrowUp />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${a ? nombreCorto(a) : c}`} onClick={() => quitar(c)}>
                          <X />
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {idea.length > 1 ? (
              <tfoot>
                <tr className="border-t border-border font-medium">
                  <td className="px-2 py-1">Total</td>
                  <td className={num}>{total === null ? "—" : `≈ ${total} g`}</td>
                  <td />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>

        <div role="group" aria-label="De dónde sale la ración" className="flex flex-wrap gap-1">
          {ORIGENES.map((o) => (
            <Button key={o.clave} type="button" size="lg" variant={origen === o.clave ? "secondary" : "ghost"} aria-pressed={origen === o.clave} onClick={() => setOrigen(o.clave)}>
              {o.etiqueta}
            </Button>
          ))}
        </div>

        {origen === "biblioteca" ? (
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Ración de la biblioteca" className={cn(SELECT, "min-w-0 flex-1")} value={deLaBiblioteca} onChange={(e) => setDeLaBiblioteca(e.target.value)}>
              <option value="">Elige una ración</option>
              {libres.map((a) => (
                <option key={a.clave} value={a.clave}>
                  {nombreCorto(a)} · ≈ {gramosDeLaRacion(a) ?? "—"} g
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={!deLaBiblioteca || llena}
              onClick={() => {
                const a = de(deLaBiblioteca);
                if (a) poner(a, false);
                setDeLaBiblioteca("");
              }}
            >
              <Plus /> Añadir
            </Button>
          </div>
        ) : null}

        {origen === "usda" ? (
          <div className="flex flex-col gap-2">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                buscar();
              }}
            >
              <Input aria-label="Alimento de USDA" className="min-w-0 flex-1" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
              <Button type="submit" size="lg" variant="outline" disabled={buscando || q.trim().length < 2}>
                <Search /> Buscar
              </Button>
            </form>
            {errorDeBusqueda ? (
              <p role="alert" className="text-sm text-destructive">
                {errorDeBusqueda}
              </p>
            ) : null}
            {resultados ? (
              resultados.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ningún alimento con «{q.trim()}».</p>
              ) : (
                <div className="relative max-h-72 overflow-y-auto rounded-md border border-border">
                  <table className="w-full text-sm" aria-label="Alimentos de USDA">
                    <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-2 py-1.5 text-left font-medium">Alimento</th>
                        <th scope="col" className="px-2 py-1.5 text-right font-medium">Hidratos / 100</th>
                        <th scope="col" className="w-12 px-1 py-1.5">
                          <span className="sr-only">Añadir</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {resultados.map((f) => (
                        <tr key={f.fdc_id} className="border-t border-border">
                          <td className="px-2 py-1 align-middle">
                            {f.nombre_es}
                            <span className="block text-xs text-muted-foreground">{f.nombre_en}</span>
                          </td>
                          <td className={num}>
                            {f.hidratos_100} {f.unidad}
                            {f.fibra_alta ? <span className="block text-xs text-muted-foreground">fibra alta</span> : null}
                          </td>
                          <td className="px-1 py-0.5 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Añadir ${f.nombre_es}`}
                              disabled={llena}
                              onClick={() => {
                                const ya = todas.find((a) => a.usda?.fdc_id === f.fdc_id);
                                poner(ya ?? racionDeUsda(f, todas.map((a) => a.clave)), !ya);
                              }}
                            >
                              <Plus />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
          </div>
        ) : null}

        {origen === "etiqueta" ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_6rem_6rem_auto] sm:items-end">
            <label className="col-span-2 flex flex-col gap-1 text-xs text-muted-foreground sm:col-span-1">
              Nombre
              <Input value={etiqueta.nombre} maxLength={80} onChange={(e) => setEtiqueta((x) => ({ ...x, nombre: e.target.value }))} autoComplete="off" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Hidratos / 100
              <Input inputMode="decimal" value={etiqueta.h} onChange={(e) => setEtiqueta((x) => ({ ...x, h: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Unidad
              <select className={SELECT} value={etiqueta.unidad} onChange={(e) => setEtiqueta((x) => ({ ...x, unidad: e.target.value as DatosDeLaEtiqueta["unidad"] }))}>
                <option value="g">g</option>
                <option value="ml">ml</option>
                <option value="pieza">pieza</option>
              </select>
            </label>
            <label className={cn("flex flex-col gap-1 text-xs text-muted-foreground", etiqueta.unidad !== "pieza" && "invisible")}>
              g / pieza
              <Input inputMode="decimal" value={etiqueta.g} disabled={etiqueta.unidad !== "pieza"} onChange={(e) => setEtiqueta((x) => ({ ...x, g: e.target.value }))} />
            </label>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="col-span-2 sm:col-span-1"
              disabled={!etiquetaValida || llena}
              onClick={() => {
                poner(
                  racionSegunEtiqueta(
                    { nombre: etiqueta.nombre, hidratos_100: hEtiqueta, unidad: etiqueta.unidad, ...(etiqueta.unidad === "pieza" ? { g_por_pieza: gEtiqueta } : {}) },
                    todas.map((a) => a.clave),
                  ),
                  true,
                );
                setEtiqueta({ nombre: "", h: "", unidad: "g", g: "" });
              }}
            >
              <Plus /> Añadir
            </Button>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" size="lg" variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="button" size="lg" disabled={idea.length === 0} onClick={() => onGuardar({ idea, nuevas: nuevas.filter((a) => idea.includes(a.clave)) })}>
            Hecho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
