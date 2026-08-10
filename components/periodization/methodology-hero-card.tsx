"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ResumenSectionHeading } from "./resumen-section-heading";

/**
 * La metodología del plan, al pie del "Resumen".
 *
 * Es CONFIGURACIÓN —se toca una vez y no se vuelve—, no estado del plan, así
 * que se subordina: rótulo de sección como las de arriba y una línea de texto.
 *
 * Antes el estado "sí hay metodología" era una píldora con borde y fondo junto
 * a un enlace suelto: una tercera caja al final de una pantalla que ya era toda
 * cajas, y encima sin rótulo que dijera de qué sección formaba parte.
 */

/** Sin metodología asignada — es un hueco, y un hueco SÍ se dibuja. */
export function MethodologyMissingCard({
  onAssignClick,
}: {
  onAssignClick: () => void;
}) {
  return (
    <section aria-labelledby="resumen-metodologia" className="flex flex-col gap-2">
      <ResumenSectionHeading id="resumen-metodologia">
        Metodología
      </ResumenSectionHeading>
      {/* El ÚNICO recuadro que queda en la pestaña, y se lo gana: un estado
          vacío accionable es justo lo que un borde punteado sabe decir —"aquí
          falta algo que puedes rellenar"—. 1px, no 2: es un aviso, no una
          alarma. */}
      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-border px-4 py-3 sm:flex-row sm:items-center">
        <Sparkles
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-sm font-medium text-foreground">
            Este plan no tiene metodología asignada
          </p>
          <p className="text-xs text-muted-foreground">
            Asígnala para ver el cumplimiento de zonas y poder generar semanas
            con IA.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={onAssignClick}
        >
          Asignar metodología
        </Button>
      </div>
    </section>
  );
}

/** Con metodología — una línea, sin píldora ni caja. */
export function MethodologyActiveBadge({
  name,
  onChangeClick,
}: {
  name: string;
  onChangeClick: () => void;
}) {
  return (
    <section aria-labelledby="resumen-metodologia" className="flex flex-col gap-2">
      <ResumenSectionHeading id="resumen-metodologia">
        Metodología
      </ResumenSectionHeading>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-foreground">{name}</span>
        <button
          type="button"
          onClick={onChangeClick}
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          Cambiar
        </button>
      </p>
    </section>
  );
}
