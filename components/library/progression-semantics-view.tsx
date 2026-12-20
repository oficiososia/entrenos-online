/**
 * ESQUELETO + PERILLA — la progresión de una celda contada como la piensa el
 * coach (Boceto B).
 *
 * Su doctrina dice que una escalera es un ESQUELETO fijo con UNA PERILLA que
 * gira ("se funden las piezas", "encoge el descanso", "rota la forma"). Antes
 * de esto, la rejilla enseñaba diez líneas de mono truncadas a ~17 caracteres y
 * el coach tenía que comparar con el dedo. Aquí se dice en dos líneas:
 *
 *     ~1.800 m Z6 en 2–3 bloques con R=100–200 Z1        ← gris: lo que NO cambia
 *   ↳ cada peldaño una forma distinta de gastar los 1.800  ← negrita: lo que gira
 *
 * De dónde sale: el jsonb `workout_blocks.progression_semantics`, ya parseado
 * en la query con el mismo lector que usa el motor. **140 de las 462 celdas no
 * lo tienen**, y ahí esto no pinta NADA — ni un "?" ni un hueco que parezca un
 * error. La ausencia de semántica no es una anomalía que avisar; es lo normal
 * en un tercio del catálogo.
 *
 * Tipografía: 12 px (`text-xs`) para las dos líneas, que es la escala de
 * `/usage` y lo que la auditoría pide para lo que importa. El 10–11 px se
 * reserva para la notación mono de los peldaños.
 */
import * as React from "react";

import { cn } from "@/lib/utils";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";

/* -------------------------------------------------------------------------- */
/* Dirección                                                                   */
/* -------------------------------------------------------------------------- */

const DIRECTION_GLYPH: Record<ProgressionSemantics["direccion"], string> = {
  hacia_continuo: "→",
  rotacion: "⟳",
};

const DIRECTION_LABEL: Record<ProgressionSemantics["direccion"], string> = {
  hacia_continuo:
    "Rampa: fraccionado hacia continuo — las piezas se funden y el descanso encoge",
  rotacion:
    "Rotación: se rotan formas del repertorio a volumen fijo — la dureza sube y baja adrede",
};

/**
 * El eje de la progresión en un glifo. `→` rampa, `⟳` rotación. Importa porque
 * cambia lo que significa una bajada: en una rotación, bajar es doctrina.
 */
export function DirectionIcon({
  direccion,
  className,
}: {
  direccion: ProgressionSemantics["direccion"];
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={DIRECTION_LABEL[direccion]}
      title={DIRECTION_LABEL[direccion]}
      className={cn(
        "shrink-0 font-semibold leading-none text-muted-foreground",
        className,
      )}
    >
      {DIRECTION_GLYPH[direccion]}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Confianza y origen                                                          */
/* -------------------------------------------------------------------------- */

/**
 * La marca de "esto habría que mirarlo": un punto de 6 px, hueco en confianza
 * media y relleno en baja. 39 celdas del catálogo están en esa cola de revisión
 * y el coach necesita saber CUÁLES sin que la rejilla se llene de avisos — por
 * eso es un punto y no un chip, y por eso en confianza alta no existe.
 */
export function ConfidenceMark({ confianza }: { confianza: ProgressionSemantics["confianza"] }) {
  if (confianza === "alta") return null;
  const label =
    confianza === "baja"
      ? "Confianza baja — bloque pendiente de revisar contigo"
      : "Confianza media — bloque en la cola de revisión";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-testid={`confianza-${confianza}`}
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full border border-muted-foreground/70",
        confianza === "baja" && "bg-muted-foreground/70",
      )}
    />
  );
}

/**
 * La flecha de la perilla. Violeta cuando la escribió el agente (mismo idioma
 * que las alternativas colgadas: violeta = lo propuso la IA) y tinta normal
 * cuando la corrigió el coach — que es canon y no debe parecer una sugerencia.
 */
function KnobArrow({ origen }: { origen: ProgressionSemantics["origen"] }) {
  const isCoach = origen === "coach";
  return (
    <span
      aria-hidden="true"
      title={isCoach ? "Corregida por el coach" : "Leída por el copiloto"}
      data-testid={`perilla-origen-${origen}`}
      className={cn(
        "shrink-0 font-bold",
        isCoach ? "text-foreground" : "text-violet-600 dark:text-violet-400",
      )}
    >
      ↳
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Cabecera esqueleto + perilla                                                */
/* -------------------------------------------------------------------------- */

/**
 * `cell` → dentro de la rejilla: una línea cada cosa, truncadas, con el texto
 * completo en el `title` (hay 400 celdas y ninguna puede crecer sin medida).
 * `popover` → dentro del editor de peldaños: hay sitio, así que se lee entero.
 */
export function ProgressionHeader({
  semantics,
  variant,
}: {
  semantics: ProgressionSemantics;
  variant: "cell" | "popover";
}) {
  const { esqueleto, perilla, direccion, confianza, origen } = semantics;
  if (!esqueleto && !perilla) return null;
  const inCell = variant === "cell";

  return (
    <div
      data-testid="progression-header"
      className={cn(
        "flex w-full min-w-0 flex-col gap-px",
        inCell ? "text-left" : "gap-0.5 rounded-md border bg-muted/20 p-2 text-left",
      )}
    >
      {esqueleto && (
        <p
          data-testid="progression-esqueleto"
          title={esqueleto}
          className={cn(
            "min-w-0 text-xs leading-snug text-muted-foreground",
            inCell && "truncate",
          )}
        >
          {esqueleto}
        </p>
      )}
      {perilla && (
        <p
          data-testid="progression-perilla"
          title={perilla}
          className={cn(
            "flex min-w-0 items-baseline gap-1 leading-snug",
            inCell ? "text-xs" : "text-sm",
          )}
        >
          <KnobArrow origen={origen} />
          <span
            className={cn("min-w-0 font-semibold text-foreground", inCell && "truncate")}
          >
            {perilla}
          </span>
          <DirectionIcon direccion={direccion} className={inCell ? "text-xs" : "text-sm"} />
          <ConfidenceMark confianza={confianza} />
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Modo compacto                                                               */
/* -------------------------------------------------------------------------- */

/**
 * "Progresión compacta" = la escalera entera resumida en UNA frase, que es
 * exactamente lo que el coach pidió. Solo la perilla y el eje: ni esqueleto, ni
 * peldaños, ni barras. Sin perilla devuelve null y la celda cae al arco de
 * siempre (`primero → último`), que sigue siendo información real.
 */
export function ProgressionKnobLine({ semantics }: { semantics: ProgressionSemantics }) {
  if (!semantics.perilla) return null;
  return (
    <p
      data-testid="progression-knob-line"
      title={semantics.perilla}
      className="flex w-full min-w-0 items-baseline justify-center gap-1 text-xs leading-snug"
    >
      <DirectionIcon direccion={semantics.direccion} className="text-xs" />
      <span className="min-w-0 truncate text-foreground/90">{semantics.perilla}</span>
      <ConfidenceMark confianza={semantics.confianza} />
    </p>
  );
}
