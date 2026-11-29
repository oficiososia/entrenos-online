"use client";

/**
 * Las acciones de la hoja A4 (`/competiciones/[id]/imprimir`): «Guardar en
 * PDF» abre el diálogo de impresión del navegador (en el iPad, Safari →
 * Guardar en Archivos), y «Entregado por PDF» apunta la entrega
 * (`informe_entregar`, canal `pdf`): la base copia entonces la versión a la
 * fila. No se imprimen (`no-imprimir`). En una guía, «Guardar en PDF» abre la
 * guía sola en otra pestaña con el diálogo de imprimir (`alGuardar`), con su
 * propio tamaño de página.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { entregarAction } from "@/app/(app)/competiciones/actions";
import { Button } from "@/components/ui/button";

export function AccionesDelPdf({ informeId, n, entregado, alGuardar, children }: { informeId: string; n: number; entregado: boolean; alGuardar?: () => void; children?: React.ReactNode }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  return (
    <div className="no-imprimir flex flex-wrap items-center gap-2">
      <Link href={`/competiciones/${informeId}?v=${n}`} className="foco inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground">
        ‹ Revisión
      </Link>
      {children}
      <div className="ml-auto flex flex-wrap gap-2">
        <Button variant="outline" size="lg" className="min-h-11" onClick={() => (alGuardar ? alGuardar() : window.print())}>
          Guardar en PDF
        </Button>
        <Button
          size="lg"
          className="min-h-11"
          disabled={pendiente || entregado}
          onClick={() =>
            startTransition(async () => {
              const r = await entregarAction(informeId, n, ["pdf"]);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              toast.success(`v${n} entregada por PDF`);
              router.refresh();
            })
          }
        >
          {entregado ? "Entregada por PDF" : "Entregado por PDF"}
        </Button>
      </div>
    </div>
  );
}
