"use client";

/**
 * LLEVARSE UNA CASILLA DE LA REJILLA. Al portapapeles y a ningún sitio más.
 *
 * ── Qué problema cierra ─────────────────────────────────────────────────────
 * La rejilla de la celda enseñaba trece formas posibles y no dejaba coger
 * ninguna: para pasar un `6x8'PZ4` a TrainingPeaks había que teclearlo a mano
 * mirando la pantalla. Esto pone las dos vías que esta casa ya tiene construidas
 * —TrainingPeaks por texto, intervals.icu por su mini-lenguaje— al alcance de
 * cada casilla.
 *
 * ── LO QUE NO HACE, Y ES DELIBERADO ─────────────────────────────────────────
 * No guarda: la rejilla es de solo lectura y esto no la cambia. Y no PUBLICA:
 * `stepsToIcuWorkoutText` produce texto, nada más — el camino que sí publica de
 * verdad (`lib/publish/icu-payload.ts`) no se toca desde aquí. Copiar es copiar.
 *
 * ── EL AVISO VA DELANTE ─────────────────────────────────────────────────────
 * Una casilla es `N × pieza` SIN DESCANSO ESCRITO —el esqueleto solo modela la
 * forma; el descanso es doctrina y depende de zona, disciplina y nivel—, así que
 * un `6x8'` exportado tal cual son 48' seguidos en Z4: un entreno imposible.
 * Regla suya, literal: «si un entreno no se puede exportar de forma ejecutable,
 * la pantalla tiene que DECIRLO antes de dejar copiar, no publicar un entreno
 * imposible en silencio. Eso es un aviso, no un veto: él decide». De modo que se
 * avisa con la cifra concreta de esa casilla y los botones siguen habilitados.
 *
 * ── POR QUÉ TAN PEQUEÑO ─────────────────────────────────────────────────────
 * Porque la tabla es la pantalla y esto va DENTRO de cada casilla. El aviso
 * lleva solo su cifra (`sale como 48' seguidos en Z4`) y la frase entera vive
 * una sola vez en la leyenda de debajo: repetir el texto largo en cada casilla
 * es exactamente lo que ya tapó la rejilla una vez, cuando se enumeraba su
 * vocabulario trece veces seguidas.
 *
 * La voz es de TÚ, que quien mira esto es el entrenador. Los comentarios siguen
 * en tercera persona, que los lee quien programa.
 */

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  avisoDeCasillaSinDescanso,
  casillaAEstructura,
  type CasillaDeRejilla,
  type MetricaDeZona,
} from "@/lib/library/casilla-a-estructura";
import { stepsToIcuWorkoutText } from "@/lib/publish/icu-workout-text";
import {
  structureToTrainingPeaksLaps,
  type DisciplineCode,
} from "@/lib/workouts/trainingpeaks-format";
import { cn } from "@/lib/utils";

/**
 * La explicación ENTERA del aviso. Vive aquí y la leyenda de la rejilla la
 * reexporta para escribirla una sola vez: dos redacciones del mismo aviso en la
 * misma pantalla acaban divergiendo, y ésta dice lo que el entrenador tiene que
 * hacer al pegar.
 */
export const AVISO_SIN_DESCANSO_ENTERO =
  "la rejilla escribe la FORMA (tantas repeticiones por pieza), no la recuperación: entre repetición y " +
  "repetición no hay descanso escrito. Copiada tal cual, esa casilla llega a TrainingPeaks o a " +
  "intervals.icu como un único bloque continuo en la zona, que no se puede hacer del tirón. Se te avisa " +
  "y se te deja copiar: el descanso lo pones tú en el destino.";

type Via = "trainingpeaks" | "icu";

/** `null` = nada copiado todavía; `fallo` = el portapapeles dijo que no. */
type EstadoCopia = { via: Via; resultado: "ok" | "fallo" } | null;

export interface CopiarCasillaProps {
  casilla: CasillaDeRejilla;
  /** La zona de la celda (`"Z4"`). */
  zona: string;
  /** La unidad de la celda: metros o segundos. */
  unidad: "m" | "s";
  /** Para qué disciplina se formatea (natación lleva `mtr`, bici no lleva `Pace`). */
  disciplina: DisciplineCode;
  /** La métrica observada en la semilla, si la trae. Nunca se inventa. */
  metrica?: MetricaDeZona | null;
  className?: string;
}

export function CopiarCasilla({
  casilla,
  zona,
  unidad,
  disciplina,
  metrica,
  className,
}: CopiarCasillaProps) {
  const construccion = React.useMemo(
    () => casillaAEstructura({ casilla, zona, unidad, metrica }),
    [casilla, zona, unidad, metrica],
  );

  const textos = React.useMemo(() => {
    if (!construccion.ok) return null;
    return {
      trainingpeaks: structureToTrainingPeaksLaps(construccion.estructura, disciplina),
      icu:
        stepsToIcuWorkoutText({ steps: construccion.estructura.steps, discipline: disciplina }) ??
        "",
    };
  }, [construccion, disciplina]);

  const aviso = React.useMemo(
    () => avisoDeCasillaSinDescanso({ casilla, zona, unidad, metrica }),
    [casilla, zona, unidad, metrica],
  );

  const [copia, setCopia] = React.useState<EstadoCopia>(null);
  const temporizador = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, []);

  async function copiar(via: Via, texto: string) {
    if (!texto) return;
    // El fallo del portapapeles SE VE. `CopyToTrainingPeaks` lo traga en
    // silencio y ahí es tolerable (hay una pantalla entera alrededor), pero en
    // una casilla de 10px un botón que no reacciona se lee como «no hay nada
    // que copiar» — que es justo el defecto catalogado de esta casa: un error
    // nunca se enseña como ausencia de datos.
    let resultado: "ok" | "fallo" = "ok";
    try {
      await navigator.clipboard.writeText(texto);
    } catch (err: unknown) {
      console.error("[CopiarCasilla] el portapapeles falló:", err);
      resultado = "fallo";
    }
    setCopia({ via, resultado });
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setCopia(null), 2200);
  }

  // La casilla no se ha podido convertir. Se dice, y no se deja un botón muerto
  // sin explicación: el motivo viene en castellano desde el builder.
  if (!construccion.ok || textos === null) {
    return (
      <span
        className={cn(
          "text-[10px] leading-snug text-amber-700 dark:text-amber-500",
          className,
        )}
      >
        No se puede copiar esta casilla: {construccion.ok ? "" : construccion.motivo}
      </span>
    );
  }

  return (
    /* ── UNA LÍNEA, NO CUATRO ──────────────────────────────────────────────
       Esto salía entero en 12 de las 13 casillas —el aviso en dos renglones
       más dos botones— y ocupaba MÁS ALTO QUE EL PROPIO ENTRENO. Es
       literalmente lo que él pidió quitar: «hay demasiados avisos, todo eso
       hay que quitarlo de la interfaz».
       No se borra la información, se colapsa: el aviso queda en un símbolo con
       su frase entera en el `title` (y explicado a pie de tabla, una vez), y
       los botones aparecen al posarse en la casilla o al llegar con el teclado.
       `focus-within` no es opcional: sin él, quien navegue con tabulador no
       podría alcanzarlos nunca. */
    <div
      className={cn(
        "flex items-center gap-1 opacity-0 transition-opacity",
        "group-hover/casilla:opacity-100 focus-within:opacity-100",
        className,
      )}
    >
      {aviso ? (
        <span
          className="cursor-help text-[10px] leading-none text-amber-700 dark:text-amber-500"
          title={`${aviso}. ${AVISO_SIN_DESCANSO_ENTERO}`}
          aria-label={aviso}
        >
          ⚠
        </span>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        <BotonDeVia
          via="trainingpeaks"
          etiqueta="TrainingPeaks"
          texto={textos.trainingpeaks}
          copia={copia}
          onCopiar={copiar}
        />
        <BotonDeVia
          via="icu"
          etiqueta="intervals.icu"
          texto={textos.icu}
          copia={copia}
          onCopiar={copiar}
        />
      </div>
    </div>
  );
}

/**
 * Un botón de vía. Se saca aparte porque los dos comparten TODO menos la
 * etiqueta y el texto, y tenerlos duplicados es como se acaba arreglando el
 * feedback en uno y no en el otro.
 */
function BotonDeVia({
  via,
  etiqueta,
  texto,
  copia,
  onCopiar,
}: {
  via: Via;
  etiqueta: string;
  texto: string;
  copia: EstadoCopia;
  onCopiar: (via: Via, texto: string) => void;
}) {
  const hayTexto = texto.length > 0;
  const esta = copia?.via === via ? copia.resultado : null;

  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      // La casilla escribe en 10px: el `xs` de la casa (h-6, text-xs) encima de
      // ella se lee como otro plano. Se ajusta la densidad, no el componente.
      className="h-5 px-1 text-[10px] font-normal text-muted-foreground hover:text-foreground"
      onClick={() => onCopiar(via, texto)}
      disabled={!hayTexto}
      title={
        hayTexto
          ? `Copia esta casilla en formato ${etiqueta}. No guarda nada ni publica nada: solo la deja en tu portapapeles.`
          : `Esta casilla no produce texto de ${etiqueta}.`
      }
    >
      {esta === "ok" ? "Copiado ✓" : esta === "fallo" ? "No se pudo copiar" : etiqueta}
    </Button>
  );
}
