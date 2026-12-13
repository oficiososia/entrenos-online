"use client";

/**
 * LA TARJETA DE UNA PROPUESTA DE ESCRITURA DEL COPILOTO (auditoría 13-dic, N1).
 *
 * `create_library_piece`, `create_library_session` y `edit_ladder` no escriben:
 * devuelven una propuesta (`lib/ai/library-write-propuesta.ts`). Esta tarjeta la
 * enseña y SOLO su botón la guarda (`guardarPropuestaDelCopiloto`). El modelo no
 * puede saltarse el clic.
 */

import * as React from "react";
import { Check, Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { leerSalidaDePropuesta, type PropuestaDeEscritura } from "@/lib/ai/library-write-propuesta";
import { guardarPropuestaDelCopiloto } from "@/app/(app)/library/copiloto-escritura-actions";

const TITULO: Record<PropuestaDeEscritura["accion"], string> = {
  create_library_piece: "Pieza propuesta",
  create_library_session: "Sesión propuesta",
  edit_ladder: "Escalera propuesta",
};

function nombre(p: PropuestaDeEscritura): string | null {
  return p.accion === "edit_ladder" ? null : p.datos.name;
}

export function LibraryWriteProposalCard({ output }: { output: unknown }) {
  const salida = leerSalidaDePropuesta(output);
  const [estado, setEstado] = React.useState<"listo" | "guardando" | "guardado">("listo");
  if (!salida) return null;
  const { propuesta, resumen } = salida;

  async function guardar() {
    setEstado("guardando");
    try {
      const r = await guardarPropuestaDelCopiloto(propuesta);
      if (r.ok) {
        setEstado("guardado");
        toast.success("Guardado en la biblioteca");
      } else {
        setEstado("listo");
        toast.error(r.error);
      }
    } catch {
      setEstado("listo");
      toast.error("No se pudo guardar.");
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card px-3 py-2.5 text-sm" data-testid="propuesta-escritura">
      <p className="text-xs font-medium text-muted-foreground">{TITULO[propuesta.accion]}</p>
      {nombre(propuesta) ? <p className="font-medium text-foreground">{nombre(propuesta)}</p> : null}
      <code className="whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">{resumen}</code>
      {propuesta.accion === "edit_ladder" ? (
        <ol className="flex flex-col gap-0.5 font-mono text-xs text-foreground">
          {propuesta.datos.peldanos.map((p) => (
            <li key={p.peldano} className="whitespace-pre-wrap break-words">
              P{p.peldano}: {p.text}
            </li>
          ))}
        </ol>
      ) : null}
      {estado === "guardado" ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Check className="size-3.5" aria-hidden />
          Guardado
        </p>
      ) : (
        <Button
          type="button"
          size="sm"
          className="self-start pointer-coarse:min-h-11"
          onClick={guardar}
          disabled={estado === "guardando"}
        >
          {estado === "guardando" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Save className="size-3.5" aria-hidden />
          )}
          Guardar en la biblioteca
        </Button>
      )}
    </div>
  );
}
