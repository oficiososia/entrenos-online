"use client";

/**
 * «Por verificar», en `/athletes` encima de la lista: los atletas que han
 * mandado su cuestionario de alta y aún no tienen ficha. Tocar uno abre lo
 * que mandó en una hoja lateral (`ficha-del-alta.tsx`), donde el entrenador le
 * pone nivel y lo crea —y aterriza en su ficha, con todo lo de siempre— o lo
 * descarta. Con «Exportar CSV» y, si hay altas ya resueltas que aún guardan
 * sus datos, «Resueltas» para BORRARLOS (queda la prueba del consentimiento).
 * No sale si no hay nada que verificar ni que borrar. `abrir` (de
 * `?verificar=<alta>`, el botón «Verificar su ficha» de la ficha del atleta)
 * la abre al llegar.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { borrarDatosDelAltaAction, exportarAltasCsvAction } from "@/app/(app)/athletes/altas-actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { AltaDeLaBandeja } from "@/lib/altas/bandeja-queries";
import { fechaCorta } from "@/lib/altas/campos-del-alta";

import { FichaDelAlta } from "./ficha-del-alta";

function nombreDe(a: AltaDeLaBandeja): string {
  return a.cuestionario ? `${a.cuestionario.first_name} ${a.cuestionario.last_name}` : (a.para ?? "Sin nombre");
}

export function AltasPorVerificar({
  altas,
  grupos,
  abrir = null,
}: {
  altas: AltaDeLaBandeja[];
  grupos: Array<{ id: string; nombre: string }>;
  abrir?: string | null;
}) {
  const router = useRouter();
  const [abierta, setAbierta] = React.useState<string | null>(abrir);
  const [verResueltas, setVerResueltas] = React.useState(false);
  const [exportando, startTransition] = React.useTransition();
  const [borrando, startBorrar] = React.useTransition();
  const nombreDelGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));
  const pendientes = altas.filter((a) => a.estado === "pendiente");
  const conDatos = altas.filter((a) => a.estado !== "pendiente" && !a.datosBorrados);
  const alta = pendientes.find((a) => a.id === abierta) ?? null;

  const borrar = (id: string) =>
    startBorrar(async () => {
      const r = await borrarDatosDelAltaAction(id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Datos borrados");
      router.refresh();
    });

  const exportar = () =>
    startTransition(async () => {
      const r = await exportarAltasCsvAction();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `altas-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

  if (pendientes.length === 0 && conDatos.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Altas por verificar · {pendientes.length}</h2>
        <div className="flex flex-wrap gap-2">
          {conDatos.length > 0 ? (
            <Button variant="outline" className="min-h-11" onClick={() => setVerResueltas(true)}>
              Altas resueltas · {conDatos.length}
            </Button>
          ) : null}
          <Button variant="outline" className="min-h-11" disabled={exportando} onClick={exportar}>
            <Download aria-hidden="true" />
            Exportar CSV
          </Button>
        </div>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {pendientes.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => setAbierta(a.id)}
              data-ayuda="altas-fila"
              className="flex min-h-14 w-full flex-col justify-center rounded-[10px] border border-border bg-card px-4 py-2 text-left active:bg-muted"
            >
              <span className="block truncate font-medium text-foreground">
                {nombreDe(a)}
                {a.reabierta ? <span className="ml-2 text-xs font-normal text-muted-foreground">reabierta</span> : null}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {[
                  a.esCompletar
                    ? `completar a ${a.completa ? `${a.completa.first_name} ${a.completa.last_name}` : "una ficha borrada"}`
                    : null,
                  fechaCorta(a.enviadaEn),
                  a.grupoId ? nombreDelGrupo.get(a.grupoId) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={alta != null} onOpenChange={(o) => (o ? null : setAbierta(null))}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {alta ? (
            <>
              <SheetHeader>
                <SheetTitle>{nombreDe(alta)}</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">
                <FichaDelAlta key={alta.id} alta={alta} onCerrada={() => setAbierta(null)} />
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Sheet open={verResueltas} onOpenChange={setVerResueltas}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Resueltas</SheetTitle>
          </SheetHeader>
          <ul className="flex flex-col gap-2 px-4 pb-6">
            {conDatos.map((a) => (
              <li key={a.id} className="flex min-h-14 items-center gap-3 rounded-lg border border-border px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{nombreDe(a)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {a.estado === "creado" ? "Creado" : "Descartado"} · {fechaCorta(a.enviadaEn)}
                  </span>
                </span>
                <AlertDialog>
                  <AlertDialogTrigger render={<Button variant="outline" className="min-h-11" disabled={borrando} />}>
                    Borrar datos
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>¿Borrar el cuestionario de {nombreDe(a)}?</AlertDialogTitle>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel className="min-h-11">Cancelar</AlertDialogCancel>
                      <AlertDialogAction className="min-h-11" onClick={() => borrar(a.id)}>
                        Borrar
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </section>
  );
}
