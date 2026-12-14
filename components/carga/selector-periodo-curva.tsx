import Link from "next/link";
import Form from "next/form";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextoDeEnlacePendiente } from "@/components/carga/enlace-pendiente";
import {
  PARAMS_CURVA,
  PRIMER_DIA_PEDIBLE,
  hrefDelPeriodo,
  opcionesDelSelector,
  rangoDelPreset,
  type PeriodoCurva,
} from "@/lib/carga/periodo-curva";

/**
 * El periodo de la pestaña «Carga» — UNO para la pestaña: lo siguen la tabla
 * de volúmenes y la curva de potencia. Server component, sin estado: cada
 * botón es un enlace a la misma página con `?curva=…` (el periodo vive en la
 * URL, `lib/carga/periodo-curva.ts`; el parámetro conserva su nombre para no
 * romper enlaces). «Fechas» abre un formulario GET (`next/form`: navega sin
 * recargar) con desde–hasta. «Comparar» quita o pone el periodo anterior; en
 * «todo» no aparece.
 *
 * Táctil: el `overflow-hidden` del grupo (las esquinas redondeadas) recorta el
 * área ampliada de `touch-target`, así que con el dedo cada segmento mide 44 px
 * de alto de verdad (`pointer-coarse:h-11`, QA 14-dic #8); el escritorio no cambia. Lo pinta `app/(app)/athletes/[id]/carga/page.tsx`, al
 * principio de la pestaña.
 */

const SEGMENTO =
  "touch-target inline-flex h-8 items-center justify-center pointer-coarse:h-11 pointer-coarse:min-w-11 px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-colors foco focus-visible:ring-inset ";

export function SelectorPeriodoCurva({
  base,
  periodo,
  hoy,
  conservarAlComparar,
}: {
  /** La ruta de la página (`/athletes/<id>/carga`). */
  base: string;
  periodo: PeriodoCurva;
  hoy: string;
  /**
   * Lo que «Comparar» conserva de la URL (la agrupación de volúmenes, `vol`):
   * poner o quitar el anterior no cambia el periodo. Los botones de periodo
   * no lo conservan, a propósito.
   */
  conservarAlComparar?: Readonly<Record<string, string>>;
}) {
  const opciones = opcionesDelSelector(hoy);
  const { preset, comparar } = periodo;
  const noventaDias = rangoDelPreset("90d", hoy).desde;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <nav
          aria-label="Periodo"
          className="inline-flex flex-wrap overflow-hidden rounded-lg border border-border"
        >
          {opciones.map((o, i) => {
            const activo = o.preset === preset;
            const href =
              o.preset === "fechas"
                ? hrefDelPeriodo(base, {
                    preset: "fechas",
                    comparar,
                    // Desde «todo» no hay primer día: se parte de los 90 d.
                    desde: periodo.fechasPedidas?.desde ?? periodo.desde ?? noventaDias,
                    hasta: periodo.fechasPedidas?.hasta ?? periodo.hasta,
                  })
                : hrefDelPeriodo(base, { preset: o.preset, comparar });
            return (
              <Link
                key={o.preset}
                href={href}
                scroll={false}
                title={o.larga}
                aria-current={activo ? "page" : undefined}
                className={cn(
                  SEGMENTO,
                  i > 0 && "border-l border-border",
                  activo
                    ? "bg-primary/10 font-semibold text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <TextoDeEnlacePendiente>{o.corta}</TextoDeEnlacePendiente>
              </Link>
            );
          })}
        </nav>

        {preset !== "todo" ? (
          <Link
            href={hrefDelPeriodo(base, {
              preset,
              comparar: !comparar,
              desde: periodo.fechasPedidas?.desde,
              hasta: periodo.fechasPedidas?.hasta,
              extra: conservarAlComparar,
            })}
            scroll={false}
            role="switch"
            aria-checked={comparar}
            className={cn(
              SEGMENTO,
              "gap-1.5 rounded-lg border border-border",
              comparar ? "text-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-3.5 items-center justify-center rounded-[4px] border",
                comparar ? "border-primary bg-primary text-primary-foreground" : "border-input",
              )}
            >
              {comparar ? <Check className="size-3" /> : null}
            </span>
            <TextoDeEnlacePendiente>Comparar</TextoDeEnlacePendiente>
          </Link>
        ) : null}
      </div>

      {preset === "fechas" ? (
        <Form action={base} scroll={false} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name={PARAMS_CURVA.preset} value="fechas" />
          {!comparar ? <input type="hidden" name={PARAMS_CURVA.comparar} value="no" /> : null}
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Desde
            <Input
              type="date"
              name={PARAMS_CURVA.desde}
              required
              min={PRIMER_DIA_PEDIBLE}
              max={hoy}
              defaultValue={periodo.fechasPedidas?.desde ?? ""}
              aria-invalid={periodo.aviso ? true : undefined}
              className="w-40"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Hasta
            <Input
              type="date"
              name={PARAMS_CURVA.hasta}
              required
              min={PRIMER_DIA_PEDIBLE}
              max={hoy}
              defaultValue={periodo.fechasPedidas?.hasta ?? ""}
              aria-invalid={periodo.aviso ? true : undefined}
              className="w-40"
            />
          </label>
          <Button type="submit" variant="secondary">
            Ver
          </Button>
          {periodo.aviso ? (
            <p role="alert" className="self-center text-xs text-destructive">
              {periodo.aviso}
            </p>
          ) : null}
        </Form>
      ) : null}
    </div>
  );
}
