/**
 * Estado de «esta sección es solo para entrenadores»: lo pintan las páginas de
 * Conocimiento y Metodologías cuando la cuenta entra en la app del entrenador
 * pero no es coach ni admin (p. ej. el rol de prueba). Antes la action lanzaba
 * y la persona veía «Algo fue mal» sin salida.
 */
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";

export function SoloEntrenadores({ seccion }: { seccion: string }) {
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto px-4 py-4 sm:px-6">
      <PageHeader title={seccion} />
      <div
        role="status"
        className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-md border border-dashed border-border p-6 text-center"
      >
        <p className="text-sm font-medium text-foreground">
          Esta sección es solo para entrenadores.
        </p>
        <p className="text-sm text-muted-foreground">
          Tu cuenta no tiene permiso para ver ni editar {seccion.toLowerCase()}. Si lo necesitas,
          pídele acceso a quien administra la cuenta.
        </p>
        <Button variant="outline" render={<Link href="/dashboard" />} className="min-h-11">
          <ArrowLeft aria-hidden="true" />
          Volver al inicio
        </Button>
      </div>
    </div>
  );
}
