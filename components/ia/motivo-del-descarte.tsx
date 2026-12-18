"use client";

/**
 * Los botones OPCIONALES del motivo de un descarte (decisión D3 del dueño,
 * 17-dic; docs/ia/retroalimentacion-fase1.md §7): «Muy duro · Muy suave · No
 * encaja · Formato · Otro». Se enseñan en la tarjeta ya plegada, después de
 * «Descartar»; nada es obligatorio, no hay ventana, y «Otro» abre una línea
 * de texto que también se puede dejar vacía.
 *
 * Pieza compartida: la usan todas las tarjetas que descartan una propuesta
 * registrada. Sin `decisionId` (la tabla no existe o el registro falló) no
 * pinta nada. Táctil: cada botón mide 44 px de alto (iPad sin hover).
 */

import { useState, useTransition } from "react";

import { ponerMotivoDelDescarte } from "@/app/(app)/retroalimentacion-actions";
import { MAX_MOTIVO, MOTIVOS, type MotivoCodigo } from "@/lib/ai/retroalimentacion/tipos";
import { cn } from "@/lib/utils";

export function MotivoDelDescarte({ decisionId, className }: { decisionId: string | null | undefined; className?: string }) {
  const [elegido, setElegido] = useState<MotivoCodigo | null>(null);
  const [texto, setTexto] = useState("");
  const [textoGuardado, setTextoGuardado] = useState(false);
  const [, startTransition] = useTransition();

  if (!decisionId) return null;

  function elegir(codigo: MotivoCodigo) {
    setElegido(codigo);
    setTextoGuardado(false);
    startTransition(() => {
      void ponerMotivoDelDescarte(decisionId!, { codigo });
    });
  }

  function guardarTexto() {
    const t = texto.trim();
    if (!t || textoGuardado) return;
    setTextoGuardado(true);
    startTransition(() => {
      void ponerMotivoDelDescarte(decisionId!, { codigo: "otro", texto: t });
    });
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label="Motivo del descarte (opcional)">
      {MOTIVOS.map((m) => (
        <button
          key={m.codigo}
          type="button"
          aria-pressed={elegido === m.codigo}
          onClick={() => elegir(m.codigo)}
          className={cn(
            "foco inline-flex min-h-11 items-center rounded-full border px-3.5 text-xs font-medium transition-colors",
            elegido === m.codigo
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-background text-muted-foreground active:bg-muted",
          )}
        >
          {m.texto}
        </button>
      ))}
      {elegido === "otro" && (
        <input
          type="text"
          value={texto}
          maxLength={MAX_MOTIVO}
          onChange={(e) => {
            setTexto(e.target.value);
            setTextoGuardado(false);
          }}
          onBlur={guardarTexto}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              guardarTexto();
            }
          }}
          aria-label="Otro motivo"
          autoFocus
          className="foco min-h-11 min-w-0 flex-1 basis-48 rounded-md border border-border bg-background px-3 text-sm"
        />
      )}
    </div>
  );
}
