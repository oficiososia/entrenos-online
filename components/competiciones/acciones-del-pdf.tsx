"use client";

/**
 * Las acciones del PDF. «Guardar en PDF» abre el diálogo de impresión del
 * navegador (en el iPad, Safari → Guardar en Archivos); «Marcar como
 * entregado» apunta la entrega (`informe_entregar`, canal `pdf`) cuando el
 * entrenador confirma que se lo ha pasado: la base copia entonces la versión
 * a la fila. Nada se apunta solo al abrir el PDF (QA 29-nov: una entrega que
 * no ha pasado no se registra).
 *
 * `MarcarComoEntregado` lo usan la hoja A4 (`/competiciones/[id]/imprimir`,
 * aquí) y la barra de la revisión (`revision.tsx`): el botón está en el
 * expediente, no solo dentro de la hoja. No se imprimen (`no-imprimir`). En
 * una guía, «Guardar en PDF» abre la guía sola en otra pestaña con el diálogo
 * de imprimir (`alGuardar`), con su propio tamaño de página.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { entregarAction } from "@/app/(app)/competiciones/actions";
import { Button } from "@/components/ui/button";

export function AccionesDelPdf({ informeId, n, entregado, alGuardar, children }: { informeId: string; n: number; entregado: boolean; alGuardar?: () => void; children?: React.ReactNode }) {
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
        <MarcarComoEntregado informeId={informeId} n={n} entregado={entregado} />
      </div>
    </div>
  );
}

/** «Marcar como entregado»: apunta la entrega por PDF de la versión `n`; ya apuntada, lo dice (sin botón). */
export function MarcarComoEntregado({ informeId, n, entregado, rotulo = "Marcar como entregado" }: { informeId: string; n: number; entregado: boolean; rotulo?: string }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  if (entregado) return <span className="inline-flex min-h-11 items-center text-sm text-muted-foreground">Entregado por PDF ✓</span>;
  return (
    <Button
      size="lg"
      className="min-h-11"
      disabled={pendiente}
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
      {pendiente ? "Apuntando…" : rotulo}
    </Button>
  );
}
