"use client";

/**
 * importar-dialogo.tsx — Importar una lista de carreras PEGANDO su JSON (el
 * del calendario del grupo, `docs/calendarios/2027-adarraga.json`) o un CSV.
 * Vista previa fila a fila con lo que se entendió y los errores, antes de
 * escribir nada; las del bloque «grupo» se apuntan al grupo que elijas. Las
 * que ya están en el calendario (mismo nombre y fecha) no se duplican. Lo
 * monta `calendario-de-carreras.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { textoDeFechas } from "@/lib/carreras/carrera";
import { claveDeCarrera, leerListaDeCarreras } from "@/lib/carreras/importar";
import type { GrupoDelCalendario } from "@/lib/carreras/carreras-queries";
import { importarCarrerasAction } from "@/app/(app)/carreras/actions";

export function ImportarDialogo({
  abierto,
  onCerrar,
  grupos,
  existentes,
}: {
  abierto: boolean;
  onCerrar: () => void;
  grupos: GrupoDelCalendario[];
  /** Claves (`claveDeCarrera`) de las que ya están en el calendario. */
  existentes: ReadonlySet<string>;
}) {
  const router = useRouter();
  const [texto, setTexto] = React.useState("");
  const [grupoId, setGrupoId] = React.useState<string>(grupos[0]?.id ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const lista = React.useMemo(() => leerListaDeCarreras(texto), [texto]);
  const validas = lista.carreras.filter((c) => c.datos);
  const nuevas = validas.filter((c) => !existentes.has(claveDeCarrera(c.datos!.nombre, c.datos!.fecha)));
  const delGrupo = validas.filter((c) => c.bloque === "grupo");

  function importar() {
    setError(null);
    startTransition(async () => {
      const r = await importarCarrerasAction(texto, delGrupo.length > 0 && grupoId ? grupoId : null);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      const creadas = r.data.filter((x) => x.estado === "creada").length;
      const fallos = r.data.filter((x) => x.estado === "error" || x.grupo === "error");
      if (fallos.length > 0) setError(fallos.map((x) => `${x.nombre}: ${x.error}`).join(" · "));
      toast.success(`${creadas} ${creadas === 1 ? "carrera nueva" : "carreras nuevas"} en tu calendario`);
      if (fallos.length === 0) {
        setTexto("");
        onCerrar();
      }
      router.refresh();
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar carreras</DialogTitle>
          <DialogDescription>
            Pega el JSON del calendario (una lista, o «grupo» y «subgrupos») o un CSV con cabecera (nombre, fecha, fin,
            lugar, prioridad, deporte, distancia, por_equipos, categorias, enlace…). Nada se escribe hasta que pulses
            «Importar».
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="importar-texto">Lista de carreras</Label>
            <Textarea
              id="importar-texto"
              rows={6}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder='{ "grupo": [ { "nombre": "…", "fecha": "2027-01-30", "lugar": "…", "prioridad": "A" } ] }'
              className="max-h-40 overflow-y-auto font-mono text-xs [field-sizing:fixed]"
              disabled={isPending}
            />
          </div>

          {lista.errores.length > 0 ? (
            <p role="alert" className="text-sm text-destructive">
              {lista.errores.join(" ")}
            </p>
          ) : null}

          {lista.carreras.length > 0 ? (
            <div className="max-h-64 overflow-y-auto rounded-md border border-border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">#</th>
                    <th className="px-2 py-1.5 font-medium">Carrera</th>
                    <th className="px-2 py-1.5 font-medium">Fecha</th>
                    <th className="px-2 py-1.5 font-medium">Para</th>
                    <th className="px-2 py-1.5 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.carreras.map((c) => {
                    const ya = c.datos ? existentes.has(claveDeCarrera(c.datos.nombre, c.datos.fecha)) : false;
                    return (
                      <tr key={c.fila} className="border-t border-border align-top">
                        <td className="px-2 py-1.5 font-mono tabular-nums text-muted-foreground">{c.fila}</td>
                        <td className="px-2 py-1.5">
                          <span className="font-medium text-foreground">{c.nombre || "—"}</span>
                          {c.datos?.lugar ? <span className="text-muted-foreground"> · {c.datos.lugar}</span> : null}
                          {c.notas.length > 0 ? <span className="block text-muted-foreground">{c.notas.join(" · ")}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-mono tabular-nums">
                          {c.datos ? textoDeFechas(c.datos.fecha, c.datos.fecha_fin) : c.fecha || "—"}
                        </td>
                        <td className="px-2 py-1.5">
                          {c.bloque === "grupo" ? "el grupo" : c.bloque === "subgrupo" ? "subgrupo (apuntas tú)" : "—"} ·{" "}
                          <span className="font-mono">{c.prioridad}</span>
                        </td>
                        <td className={cn("px-2 py-1.5", c.error ? "text-destructive" : "text-muted-foreground")}>
                          {c.error ?? (ya ? "Ya está: se reutiliza" : "Nueva")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {delGrupo.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="importar-grupo">Apuntar las {delGrupo.length} del bloque «grupo» a</Label>
              <select
                id="importar-grupo"
                value={grupoId}
                onChange={(e) => setGrupoId(e.target.value)}
                disabled={isPending}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm pointer-coarse:h-11"
              >
                <option value="">Ningún grupo (solo al calendario)</option>
                {grupos.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCerrar} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="button" onClick={importar} disabled={isPending || validas.length === 0 || lista.errores.length > 0}>
            {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Importar {nuevas.length > 0 ? `${nuevas.length} nueva${nuevas.length === 1 ? "" : "s"}` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
