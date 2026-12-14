"use client";

/**
 * editor-de-horas.tsx — EL editor de las horas/semana: referencia, mínimo y
 * máximo, los tres números de un concepto (`horasDelAtleta`,
 * lib/periodization/horas-del-bloque.ts), con las MISMAS etiquetas en todas
 * partes:
 *   · la ficha del atleta (`athlete-ficha.tsx`; su excepción de grupo manda
 *     con estos mismos números, no hay otros),
 *   · la ficha del grupo («Lo que decide el grupo», `components/grupos/grupo-ficha.tsx`),
 *   · el alta de un atleta (`athlete-form.tsx`),
 *   · el perfil del propio atleta (`components/profile/profile-form.tsx`).
 *
 * Controlado: pinta y avisa; GUARDAR es del anfitrión (formulario con `name`,
 * acción del grupo o autoguardado). La regla de la curva es UNA,
 * `validateAtpVolumeBand` (lib/schemas.ts), la misma que vuelve a pasar el
 * servidor.
 *
 * `form`: en la ficha del atleta el `<form>` vive en la barra de abajo y los
 * inputs se asocian por el atributo HTML `form`. Sin `nombres`, los inputs no
 * llevan `name` (el anfitrión guarda desde su estado).
 */

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseFloatOrNull, round1 } from "@/components/athletes/athlete-fields";
import { validateAtpVolumeBand } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** Los tres campos, con el nombre de su columna (igual en `athletes` y en `athlete_groups`). */
export const CAMPOS_DE_HORAS = ["weekly_hours_target", "min_weekly_hours", "max_weekly_hours"] as const;
export type CampoDeHoras = (typeof CAMPOS_DE_HORAS)[number];
export type ValoresDeHoras = Record<CampoDeHoras, string>;

export const ETIQUETAS_DE_HORAS: Record<CampoDeHoras, string> = {
  weekly_hours_target: "Horas/semana",
  min_weekly_hours: "Mínimo",
  max_weekly_hours: "Máximo",
};

/** De números (o null) al texto de los inputs. */
export function valoresDeHoras(v: {
  weekly_hours_target?: number | string | null;
  min_weekly_hours?: number | string | null;
  max_weekly_hours?: number | string | null;
}): ValoresDeHoras {
  const t = (x: number | string | null | undefined) => (x == null ? "" : String(x));
  return {
    weekly_hours_target: t(v.weekly_hours_target),
    min_weekly_hours: t(v.min_weekly_hours),
    max_weekly_hours: t(v.max_weekly_hours),
  };
}

/** El error de la curva (mínimo ≤ horas/semana ≤ máximo), o null. */
export function errorDeHoras(v: ValoresDeHoras): string | null {
  return validateAtpVolumeBand({
    weekly_hours_target: parseFloatOrNull(v.weekly_hours_target),
    min_weekly_hours: parseFloatOrNull(v.min_weekly_hours),
    max_weekly_hours: parseFloatOrNull(v.max_weekly_hours),
  });
}

export function EditorDeHoras({
  idBase,
  valores,
  onCambio,
  disabled,
  form,
  nombres = false,
  cabecera,
  className,
}: {
  /** Prefijo de los `id` de los inputs (único en la página). */
  idBase: string;
  valores: ValoresDeHoras;
  onCambio: (campo: CampoDeHoras, valor: string) => void;
  disabled?: boolean;
  /** Id del `<form>` al que se asocian (atributo HTML `form`). */
  form?: string;
  /** true = cada input lleva `name` = su columna, para el FormData. */
  nombres?: boolean;
  /** La etiqueta de un campo, si el anfitrión la envuelve (p. ej. con su historial). */
  cabecera?: (campo: CampoDeHoras, etiqueta: string, htmlFor: string) => React.ReactNode;
  className?: string;
}) {
  const error = errorDeHoras(valores);
  const referencia = parseFloatOrNull(valores.weekly_hours_target);
  const sugerido: Record<CampoDeHoras, string> = {
    weekly_hours_target: "Sin fijar",
    min_weekly_hours: referencia != null ? `Sugerido: ${round1(referencia * 0.5)}` : "Sin fijar",
    max_weekly_hours: referencia != null ? `Sugerido: ${round1(referencia * 1.3)}` : "Sin fijar",
  };
  return (
    <div className={cn("@container flex flex-col gap-2", className)}>
      {/* Tres columnas solo si caben: en una caja estrecha (la ficha a 375)
          el «Sugerido: …» de Mínimo/Máximo se cortaba en «Sugerido: (» (QA
          14-dic #10). Ahí, el objetivo arriba y Mínimo/Máximo debajo. */}
      <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2 @md:grid-cols-3">
        {CAMPOS_DE_HORAS.map((campo) => {
          const id = `${idBase}-${campo}`;
          const etiqueta = ETIQUETAS_DE_HORAS[campo];
          return (
            <div
              key={campo}
              className={cn(
                "flex min-w-0 flex-col gap-1",
                campo === "weekly_hours_target" && "col-span-2 @md:col-span-1",
              )}
            >
              {cabecera ? (
                cabecera(campo, etiqueta, id)
              ) : (
                <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
                  {etiqueta}
                </Label>
              )}
              <Input
                id={id}
                name={nombres ? campo : undefined}
                form={form}
                type="number"
                inputMode="decimal"
                min={0}
                max={40}
                step={0.5}
                placeholder={sugerido[campo]}
                value={valores[campo]}
                onChange={(e) => onCambio(campo, e.target.value)}
                disabled={disabled}
                aria-invalid={error && campo !== "weekly_hours_target" ? true : undefined}
              />
            </div>
          );
        })}
      </div>
      {error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
