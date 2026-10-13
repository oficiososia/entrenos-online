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
 *
 * LAS DOS ENTRADAS SON UNA: `MethodologyMissingCard` y
 * `MethodologyActiveBadge` son estados MUTUAMENTE EXCLUYENTES del mismo sitio
 * (periodization-edit-trigger.tsx pinta uno u otro según haya metodología o
 * no), así que en pantalla nunca hay dos — no hay dos entradas que fundir en
 * una. Lo que sí había era una PROMESA FALSA: las dos abren, vía
 * `onAssignClick`/`onChangeClick`, el `EditPeriodizationDialog` ENTERO (el
 * mismo formulario que abre "Editar" en la cabecera de la página: nombre,
 * fechas, notas, preferencias, evento… y la metodología como un campo más).
 * Quien pulsaba "Cambiar" esperaba un selector de metodología y se encontraba
 * el formulario del plan.
 *
 * Aquí se arregla lo que se puede desde este fichero: que el rótulo DIGA a
 * dónde lleva. Reducir de verdad las puertas —un selector de metodología
 * aparte, o que la cabecera y el Resumen compartan una sola— exige tocar
 * `edit-periodization-dialog.tsx` y `periodization-edit-trigger.tsx`, que no
 * son de este fichero.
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
        {/* El rótulo dice el RESULTADO ("asignar metodología"), que es lo que
            un estado vacío tiene que prometer; el `title` dice el MEDIO, para
            que abrir un formulario de plan entero no sea una sorpresa. */}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={onAssignClick}
          title="Se abre «Editar periodización» — el mismo formulario que el botón «Editar» de la cabecera; la metodología es uno de sus campos"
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
        {/* "Cambiar" a secas prometía un selector de metodología y abría el
            formulario del plan entero. El rótulo dice ahora a dónde lleva —y
            de paso deja ver que es la MISMA puerta que "Editar" de la
            cabecera, no una tercera. */}
        <button
          type="button"
          onClick={onChangeClick}
          className="touch-target text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          Cambiar en «Editar periodización»
        </button>
      </p>
    </section>
  );
}
