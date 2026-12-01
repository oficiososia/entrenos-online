"use client";

/**
 * «PARA ENVIAR TÚ» (decisión del dueño, 29-nov: SIN envío automático, sin Resend).
 * El entrenador manda él los correos y le van saliendo en Competiciones: al aprobar
 * un informe o una guía cuyo canal es el correo (una persona externa o una guía),
 * el expediente enseña este bloque hasta que lo marca:
 *   · el asunto y el texto listos para copiar (los MISMOS de la pestaña «Correo»,
 *     con su pie legal: `CorreoParaVer.texto`, de `correo-html.ts`);
 *   · «Copiar correo» (asunto + texto al portapapeles);
 *   · «Abrir en mi correo» (`mailto:` con asunto y cuerpo; el «para» va vacío:
 *     la dirección de la persona no se guarda);
 *   · «Descargar PDF» (el que adjunta);
 *   · «Marcar como enviado por correo», que apunta la entrega con canal `correo`
 *     y resultado `enviado_por_entrenador` (la envió él, sin prueba de envío;
 *     migración 44), igual que «Marcar como entregado» con el PDF. Nada sale
 *     del servidor.
 * En la bandeja, mientras no lo marque, sale en «Aprobados» con «por enviar»
 * (`porEnviarPorCorreo`, `motor/bandeja.ts`); marcado, en «Entregados» con el
 * canal «Correo (lo envió el entrenador)». Lo monta `revision.tsx`.
 */
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { entregarAction } from "@/app/(app)/competiciones/actions";
import { Button } from "@/components/ui/button";
import type { CorreoParaVer } from "@/lib/preparacion-carrera/correo-html";

/** Lo que se copia: el asunto y el texto del correo (con su pie legal). */
export const textoParaCopiar = (c: Pick<CorreoParaVer, "asunto" | "texto">): string => `Asunto: ${c.asunto}\n\n${c.texto}`;

/** El `mailto:` con asunto y cuerpo y SIN destinatario (no guardamos su dirección). */
export const mailtoDelCorreo = (c: Pick<CorreoParaVer, "asunto" | "texto">): string => `mailto:?subject=${encodeURIComponent(c.asunto)}&body=${encodeURIComponent(c.texto)}`;

export function ParaEnviarTu({ informeId, n, correo, descargarPdf }: { informeId: string; n: number; correo: CorreoParaVer; descargarPdf: () => void }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(textoParaCopiar(correo));
      toast.success("Correo copiado");
    } catch {
      toast.error("No se pudo copiar: selecciónalo a mano.");
    }
  };
  return (
    <section aria-labelledby="t-para-enviar" className="flex flex-col gap-2 rounded-lg border border-amber-500/50 bg-amber-50/60 px-3 py-3 dark:bg-amber-950/20" data-bloque="para-enviar-tu">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id="t-para-enviar" className="text-base font-semibold">
          Para enviar tú
        </h2>
        <span className="text-xs text-muted-foreground">v{n} · por correo · aún sin marcar como enviada</span>
      </div>
      <table className="w-full text-sm">
        <tbody>
          <tr className="border-t border-border">
            <th scope="row" className="w-20 py-2 pr-3 text-left align-top font-medium text-muted-foreground">
              Asunto
            </th>
            <td className="break-words py-2 font-semibold">{correo.asunto}</td>
          </tr>
          <tr className="border-t border-border">
            <th scope="row" className="py-2 pr-3 text-left align-top font-medium text-muted-foreground">
              Texto
            </th>
            <td className="py-2">
              <textarea readOnly value={correo.texto} rows={8} aria-label="Texto del correo" className="w-full resize-y rounded-md border border-border bg-background px-2 py-1.5 font-mono text-[13px] leading-relaxed" onFocus={(e) => e.currentTarget.select()} />
            </td>
          </tr>
        </tbody>
      </table>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="lg" className="min-h-11" onClick={() => void copiar()}>
          Copiar correo
        </Button>
        <Button variant="outline" size="lg" className="min-h-11" render={<a href={mailtoDelCorreo(correo)} />}>
          Abrir en mi correo
        </Button>
        <Button variant="outline" size="lg" className="min-h-11" onClick={descargarPdf}>
          Descargar PDF
        </Button>
        <Button
          size="lg"
          className="min-h-11"
          disabled={pendiente}
          onClick={() =>
            startTransition(async () => {
              const r = await entregarAction(informeId, n, ["correo"]);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              toast.success(`v${n} enviada por correo`);
              router.refresh();
            })
          }
        >
          {pendiente ? "Apuntando…" : "Marcar como enviado por correo"}
        </Button>
      </div>
    </section>
  );
}
