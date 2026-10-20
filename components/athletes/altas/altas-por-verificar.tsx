"use client";

/**
 * «Por verificar», en `/athletes` encima de la lista: los atletas que han
 * mandado su cuestionario de alta y aún no tienen ficha. Tocar uno abre lo
 * que mandó en una hoja lateral (`ficha-del-alta.tsx`), donde el entrenador le
 * pone nivel y lo crea —y aterriza en su ficha, con todo lo de siempre— o lo
 * descarta. Con «Exportar CSV». No sale si no hay ninguno.
 */

import * as React from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { exportarAltasCsvAction } from "@/app/(app)/athletes/altas-actions";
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
}: {
  /** Solo las pendientes. */
  altas: AltaDeLaBandeja[];
  grupos: Array<{ id: string; nombre: string }>;
}) {
  const [abierta, setAbierta] = React.useState<string | null>(null);
  const [exportando, startTransition] = React.useTransition();
  const nombreDelGrupo = new Map(grupos.map((g) => [g.id, g.nombre]));
  const alta = altas.find((a) => a.id === abierta) ?? null;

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

  if (altas.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Por verificar · {altas.length}</h2>
        <Button variant="outline" className="min-h-11" disabled={exportando} onClick={exportar}>
          <Download aria-hidden="true" />
          Exportar CSV
        </Button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {altas.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => setAbierta(a.id)}
              className="flex min-h-14 w-full flex-col justify-center rounded-lg border border-dashed border-border bg-card px-4 py-2 text-left active:bg-muted"
            >
              <span className="block truncate font-medium text-foreground">{nombreDe(a)}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {[fechaCorta(a.enviadaEn), a.grupoId ? nombreDelGrupo.get(a.grupoId) : null].filter(Boolean).join(" · ")}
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
    </section>
  );
}
