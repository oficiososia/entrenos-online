"use client";

/**
 * tarjeta-de-entreno.tsx — UN ENTRENO EN TARJETA para las vistas previas que
 * ponen entrenos (2-nov-2026, «la vista previa es un bloc de notas»): el borde
 * y el icono de su deporte (los de las tarjetas del calendario,
 * `DisciplineBadge`), su medida y, debajo, el entreno por bloques en compacto
 * (`EntrenoPorBloquesDeTexto`, que no se inventa otra maqueta): lo que el
 * lector no lee sale tal cual, entero, en su sitio. Con `frente`, las series
 * que cambian frente a ese otro texto van marcadas y, con `conLasQueSalen`,
 * las que ya no están salen debajo tachadas. `cabecera` va a la derecha de la
 * medida (las marcas de quien la monta: «40′→45′», «igual», el lápiz…).
 *
 * La FUERZA no es un texto de series: su dosis va en una línea («3×8 (20) ·
 * ~65% 1RM · r 1′30″») y sus ejercicios en lista (`leerFuerzaEscrita`,
 * lib/strength/fuerza-escrita.ts); si no se lee, su texto tal cual.
 *
 * La usan la tabla de «Duplicar semana» (`components/periodization/tabla-de-peldanos.tsx`,
 * y el editor de cada copia en `components/grupos/plan-del-grupo/duplicar-semana-del-grupo.tsx`)
 * y la fila «por lesión» (`components/athletes/lesiones/fila-por-lesion.tsx`).
 * Los atributos que sobran (rol, clic, `data-*`) van al marco: quien la monta
 * la hace tocable.
 */

import * as React from "react";
import { Dumbbell } from "lucide-react";

import { cn } from "@/lib/utils";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { disciplinaDelLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { entrenoPorBloques } from "@/lib/workouts/entreno-por-bloques";
import { medidaCorta } from "@/lib/workouts/medida-corta";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { leerFuerzaEscrita, type FuerzaEscrita } from "@/lib/strength/fuerza-escrita";
import { EntrenoPorBloquesDeTexto } from "./entreno-por-bloques";

const BORDE: Record<string, string> = {
  natacion: "border-l-discipline-natacion",
  ciclismo: "border-l-discipline-ciclismo",
  carrera: "border-l-discipline-carrera",
  gimnasio: "border-l-muted-foreground/50",
};

/** ¿Se lee este texto por bloques (y entonces se pueden marcar o tachar sus series frente a otro)? */
export function seLeePorBloques(texto: string | null | undefined, disciplina: string | null | undefined): boolean {
  const d = deporteDelEntreno(disciplina, texto);
  return !!texto?.trim() && isDisciplineCode(d) && entrenoPorBloques(partirLibre(texto).cuerpo, d) != null;
}

/** El deporte de un entreno: el que se dice o, si no, el de la cabecera de su texto. */
export function deporteDelEntreno(disciplina: string | null | undefined, texto: string | null | undefined): string | null {
  return disciplina || disciplinaDelLibre(texto) || null;
}

/** El icono del deporte, como en las tarjetas del calendario. */
export function IconoDelDeporte({ disciplina }: { disciplina: string | null | undefined }) {
  if (isDisciplineCode(disciplina)) return <DisciplineBadge code={disciplina} size="sm" showLabel={false} className="shrink-0 px-1.5" />;
  if (disciplina === "gimnasio") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground" role="img" aria-label="Fuerza">
        <Dumbbell className="size-3" aria-hidden="true" />
      </span>
    );
  }
  return null;
}

export function TarjetaDeEntreno({
  texto,
  disciplina,
  medida,
  frente,
  conLasQueSalen = false,
  cabecera,
  cabeceraEnUnaLinea = false,
  apagada = false,
  className,
  children,
  ...marco
}: {
  texto: string | null | undefined;
  /** Su deporte; sin él, el de la cabecera del texto. */
  disciplina?: string | null;
  /** «45′», «2400 m» (`medidaCorta`, lib/workouts/medida-corta.ts); sin ella, la de su texto. */
  medida?: string | null;
  /** Marca las series que no están en este otro texto. */
  frente?: string | null;
  conLasQueSalen?: boolean;
  /** A la derecha de la medida. */
  cabecera?: React.ReactNode;
  /** La cabecera no parte de línea (un selector y un lápiz junto a la marca, sin dejar la tarjeta alta y vacía). */
  cabeceraEnUnaLinea?: boolean;
  /** Atenuada y tachada (lo que se quita). */
  apagada?: boolean;
  className?: string;
  /** Debajo del entreno. */
  children?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "children">) {
  const deporte = deporteDelEntreno(disciplina, texto);
  // La fuerza: su deporte, o un texto suelto que la nombra (su cabecera o su %1RM); una serie «8x400» no lo es.
  const fuerza = deporte === "gimnasio" || (deporte == null && /1RM|^\s*Fuerza\b/i.test(texto ?? "")) ? leerFuerzaEscrita(texto) : null;
  // Sin medida dada (un peldaño de la biblioteca no trae ni minutos ni metros), la del propio texto si se lee entero.
  const laMedida = medida ?? (fuerza ? null : medidaCorta({ disciplina: deporte, texto }));
  return (
    <div
      data-tarjeta-de-entreno
      data-deporte={deporte ?? undefined}
      {...marco}
      className={cn(
        "flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-md border border-l-4 border-border bg-card px-1.5 py-1 text-left dark:bg-input/30",
        (deporte && BORDE[deporte]) || "border-l-border",
        apagada && "opacity-70 [&_*]:line-through",
        className,
      )}
    >
      {laMedida || cabecera || deporte ? (
        <div className="flex min-w-0 items-center gap-1.5">
          <IconoDelDeporte disciplina={deporte} />
          {laMedida ? <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-foreground">{laMedida}</span> : null}
          {cabecera ? (
            <span className={cn("ml-auto flex min-w-0 items-center justify-end gap-1", cabeceraEnUnaLinea ? "flex-nowrap" : "flex-wrap")}>{cabecera}</span>
          ) : null}
        </div>
      ) : null}
      {fuerza ? (
        <FuerzaEnBloques f={fuerza} />
      ) : texto?.trim() ? (
        <EntrenoPorBloquesDeTexto
          texto={texto}
          disciplina={deporte ?? ""}
          compacto
          envolver
          frente={frente}
          conLasQueSalen={conLasQueSalen}
        />
      ) : (
        <span className="text-[11px] text-muted-foreground">—</span>
      )}
      {children}
    </div>
  );
}

/** La sesión de fuerza como estructura: la dosis en una línea y los ejercicios en lista. */
function FuerzaEnBloques({ f }: { f: FuerzaEscrita }) {
  return (
    <div data-testid="fuerza-escrita" className="flex min-w-0 flex-col gap-0.5 text-[11px] leading-snug">
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="font-mono font-semibold tabular-nums text-foreground">{f.dosis}</span>
        {f.intensidad ? <span className="font-mono tabular-nums text-foreground">{f.intensidad}</span> : null}
        {f.descanso ? <span className="font-mono tabular-nums text-muted-foreground">r {f.descanso}</span> : null}
        {f.formato ? <span className="text-muted-foreground">{f.formato}</span> : null}
      </div>
      {f.ejercicios.length > 0 ? (
        <ul className="flex min-w-0 flex-wrap gap-1" aria-label="Ejercicios">
          {f.ejercicios.map((e, i) => (
            <li key={`${i}-${e}`} className="rounded bg-muted px-1 text-foreground">
              {e}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
