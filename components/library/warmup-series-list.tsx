/**
 * LAS SERIES DE UNA PIEZA, CON LAS QUE NO SE SIRVEN TACHADAS Y CON SU MOTIVO.
 *
 * Esta vista nació dentro de `block-warmup-cooldown-picker.tsx` (2026-08-12) y
 * vive aquí desde el 2026-08-30 porque hacen falta DOS pantallas para la misma
 * pregunta y la respuesta tiene que ser la misma en las dos:
 *
 *   · la ficha del BLOQUE  — «de la pieza que le he puesto a este bloque, ¿qué
 *     le llega al atleta en este peldaño?»;
 *   · la ficha de la PIEZA — «esta pieza, ¿cómo se sirve en cada peldaño de las
 *     familias de las que cuelga?» (`components/library/piece-peldanos.tsx`).
 *
 * Reusarla en vez de escribir una segunda lista es el encargo, y también la
 * regla: dos vistas del mismo dato divergen en silencio en cuanto una de las
 * dos se toca. Es literalmente el mismo componente, así que lo que él ya conoce
 * de la ficha del bloque se lee igual en la de la pieza.
 *
 * SIN `"use client"` A PROPÓSITO: no tiene estado ni manejadores, así que
 * renderiza igual en el servidor (la ficha de la pieza) que dentro de un
 * componente cliente (el picker del bloque, que sí lo es).
 *
 * LO QUE NO HACE: no decide qué se sirve. Eso lo calcula
 * `lib/library/warmup-cooldown-resolver.ts` y aquí solo se PINTA — la serie
 * llega ya marcada, con su motivo. Y su notación se pinta byte a byte: ni se
 * normaliza ni se reimprime.
 */

import { formatDuration, formatVolume } from "@/lib/format";
import {
  isSwimRole,
  SWIM_ROLE_LABELS,
  type SwimRole,
} from "@/lib/library/piece-series-order";
import type { MotivoDescarte } from "@/lib/library/warmup-cooldown-resolver";

/**
 * Una SERIE del calentamiento por defecto, tal como se sirve para este bloque.
 * Un calentamiento del entrenador puede tener varias (su 23-12-2025 son cuatro
 * series, 2.000 m); hasta 2026-08-12 el panel solo enseñaba el nombre de la
 * pieza y el contenido no se veía en ninguna parte de esa pantalla.
 */
export interface WarmupSeriesPreview {
  position: number;
  text: string | null;
  /** Metros (natación) o segundos (bici/carrera). */
  amount: number | null;
  /** `preset` = activación (la serie que empalma con el principal). */
  swimRole: string | null;
  /**
   * true si esta serie NO se sirve en este peldaño — porque el principal es Z1
   * (y Z1 no lleva activación) o porque la pieza se pasa de tamaño para este
   * bloque. Se pinta tachada en vez de esconderse: una serie que desaparece sin
   * explicación es indistinguible de un fallo de carga.
   */
  descartada?: boolean;
  /**
   * POR QUÉ no se sirve. Los tres motivos estaban nombrados en el resolutor
   * desde el principio (`MotivoDescarte`) y **ninguna pantalla los decía**: la
   * serie salía tachada con un «No se sirve» que no explicaba nada. Un aviso
   * que no dice la causa obliga a adivinarla.
   */
  motivoDescarte?: MotivoDescarte | null;
}

/** Los tres motivos del resolutor, dichos en su idioma y de tú. */
export const MOTIVO_DESCARTE_LABEL: Record<MotivoDescarte, string> = {
  tamano: "Sobra tamaño para este peldaño",
  zona_sin_activacion: "El principal es Z1, y Z1 no lleva activación",
  exceso_de_activaciones: "Tercera activación: en dos temporadas no escribiste tres",
};

/** Una cantidad en la unidad de su disciplina: metros nadando, tiempo fuera. */
export function formatScaledAmount(
  amount: number,
  measure: "meters" | "seconds",
): string {
  return measure === "meters" ? formatVolume(amount) : formatDuration(amount);
}

export function WarmupSeriesList({
  segments,
  measure,
}: {
  segments?: WarmupSeriesPreview[];
  measure?: "meters" | "seconds";
}) {
  if (!segments || segments.length === 0) return null;
  const unidad = measure ?? "meters";
  return (
    <ol className="mt-1 flex flex-col gap-1">
      {segments.map((s) => (
        <li
          key={s.position}
          className={
            s.descartada
              ? "flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/10 px-2 py-1.5 opacity-55"
              : "flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/20 px-2 py-1.5"
          }
        >
          <span className="mt-px shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
            {s.position}
          </span>
          <span
            className={
              s.descartada
                ? "min-w-0 flex-1 break-words font-mono text-xs leading-relaxed text-muted-foreground line-through"
                : "min-w-0 flex-1 break-words font-mono text-xs leading-relaxed text-foreground"
            }
          >
            {s.text ?? "—"}
          </span>
          {s.descartada ? (
            <span
              className="shrink-0 rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground"
              title={
                s.motivoDescarte
                  ? MOTIVO_DESCARTE_LABEL[s.motivoDescarte]
                  : "No se sirve en este peldaño"
              }
            >
              {s.motivoDescarte
                ? MOTIVO_DESCARTE_LABEL[s.motivoDescarte]
                : "No se sirve"}
            </span>
          ) : null}
          {/* EL PAPEL DE CADA PARTE, SEA CUAL SEA. Antes solo se marcaba la
              activación, así que «técnica» —la palabra que él usó en el
              encargo— era invisible aunque estuviera puesta. */}
          {isSwimRole(s.swimRole) ? (
            <span
              className={
                s.swimRole === "preset"
                  ? "shrink-0 rounded border border-amber-500/40 px-1 text-xs uppercase tracking-wide text-amber-700 dark:text-amber-500"
                  : "shrink-0 rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground"
              }
            >
              {SWIM_ROLE_LABELS[s.swimRole as SwimRole]}
            </span>
          ) : null}
          {s.amount != null ? (
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {formatScaledAmount(s.amount, unidad)}
            </span>
          ) : (
            /* Un hueco de medida se DICE. Callado es indistinguible de un cero,
               y es lo que hace que 20 de sus 190 calentamientos valgan cero para
               el sistema sin que se note. */
            <span
              className="shrink-0 text-xs text-amber-700 dark:text-amber-500"
              title="Esta serie no tiene medida guardada, así que para las cuentas del entreno vale cero."
            >
              sin medir
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
