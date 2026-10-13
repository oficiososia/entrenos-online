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
 * ── EL DESCANSO SE COPIA (2026-08-22), Y CON ÉL SU PROCEDENCIA ──────────────
 * Esto se llevaba la forma y tiraba el descanso. Era tolerable mientras la
 * casilla tampoco lo enseñara; dejó de serlo cuando la rejilla pasó a escribir
 * SU salida (`C/1’45"`, leída de sus propios peldaños) en vez de una
 * interpolada — copiar y perderla era borrar un número suyo delante de él.
 *
 * Ahora va dentro de la estructura, y aparece una pregunta que antes no existía:
 * de quién es ese número. Un `C/1’45"` suyo y un `C/≈1’55"` deducido del ritmo
 * del nivel valen igual en el reloj del atleta y no valen igual para él, así que
 * la marca se pinta al lado de los botones cuando el descanso NO es suyo. Lo
 * suyo se reconoce por no llevar marca, como en la casilla de arriba.
 *
 * ── EL AVISO VA DELANTE, Y AHORA CALLA CASI SIEMPRE ─────────────────────────
 * Cuando la casilla NO trae descanso —y sigue pasando fuera del agua, donde no
 * hay ciclo— un `6x8'` exportado tal cual son 48' seguidos en Z4: un entreno
 * imposible. Regla suya, literal: «si un entreno no se puede exportar de forma
 * ejecutable, la pantalla tiene que DECIRLO antes de dejar copiar, no publicar
 * un entreno imposible en silencio. Eso es un aviso, no un veto: él decide». De
 * modo que se avisa con la cifra concreta de esa casilla y los botones siguen
 * habilitados. Lo que ya no se hace es avisar cuando el descanso SÍ viaja: eso
 * sería mentir en la otra dirección y él lo escribiría dos veces.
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

import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  avisoDeCasillaSinDescanso,
  casillaAEstructura,
  type CasillaDeRejilla,
  type MetricaDeZona,
  type RasgosDeDescanso,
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
  "La rejilla no escribe la recuperación: el descanso lo pones tú en el destino.";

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
  /**
   * Los rasgos de la FILA, que son los que deciden con qué marca se escribe el
   * descanso que se copia (`r=` suyo · `r≈` deducido · `r≥` un mínimo). Sin
   * ellos el conversor marca lo más flojo, que es lo correcto en la duda pero
   * peor información de la que hay a mano en la rejilla.
   */
  rasgos?: RasgosDeDescanso;
  className?: string;
}

export function CopiarCasilla({
  casilla,
  zona,
  unidad,
  disciplina,
  metrica,
  rasgos,
  className,
}: CopiarCasillaProps) {
  const construccion = React.useMemo(
    () => casillaAEstructura({ casilla, zona, unidad, metrica, rasgos }),
    [casilla, zona, unidad, metrica, rasgos],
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
    () => avisoDeCasillaSinDescanso({ casilla, zona, unidad, metrica, rasgos }),
    [casilla, zona, unidad, metrica, rasgos],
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
          "text-xs leading-snug text-amber-700 dark:text-amber-500",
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
        // iPad: sin hover no hay con qué «posarse», así que con puntero grueso
        // los botones se ven siempre (si no, los 44 px de abajo serían un
        // botón invisible que copia al tocar sin saberlo).
        // `has-[[aria-expanded=true]]`: con el menú abierto el puntero está sobre
        // el menú y no sobre la casilla, y el disparador no puede esfumarse.
        "group-hover/casilla:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100",
        className,
      )}
    >
      {aviso ? (
        <span
          className="cursor-help text-xs leading-none text-amber-700 dark:text-amber-500"
          title={`${aviso}. ${AVISO_SIN_DESCANSO_ENTERO}`}
          aria-label={aviso}
        >
          ⚠
        </span>
      ) : null}

      {/* ── QUÉ DESCANSO SE LLEVA, Y DE QUIÉN ES ────────────────────────────
          Desde el 2026-08-22 la copia SÍ lleva el descanso, y entonces aparece
          una pregunta nueva que antes no existía: **¿es suyo o lo dedujimos
          nosotros?** Un `C/1’45"` que él escribe y un `C/≈1’55"` que sale del
          ritmo del nivel valen lo mismo en el reloj del atleta y no valen lo
          mismo para él, y esa diferencia se pierde en cuanto sale de la
          pantalla si aquí no se dice.

          Solo se pinta cuando NO es suyo: marcar lo que sí lo es sería poner
          una etiqueta en las trece casillas y tapar la tabla — la lección que
          este control ya tiene pagada. Lo suyo se reconoce por la ausencia de
          marca, igual que en la casilla de arriba. */}
      {construccion.descanso && !construccion.descanso.suyo ? (
        <span
          className="cursor-help text-xs leading-none tabular-nums text-amber-700 dark:text-amber-500"
          title={`Se copia ${construccion.descanso.notacion}, y ese número no lo escribiste tú: ${
            construccion.descanso.marca === "r≥"
              ? "falta parte de la cuenta, así que es un mínimo."
              : "se dedujo del ritmo medio de la zona para el nivel de esta celda."
          }`}
          aria-label={`Se copia ${construccion.descanso.notacion}, deducido`}
        >
          {construccion.descanso.marca}
        </span>
      ) : null}

      <MenuDeCopia
        textos={textos}
        copia={copia}
        onCopiar={copiar}
      />
    </div>
  );
}

const VIAS: ReadonlyArray<{ via: Via; etiqueta: string }> = [
  { via: "trainingpeaks", etiqueta: "TrainingPeaks" },
  { via: "icu", etiqueta: "intervals.icu" },
];

/**
 * UN solo botón «Copiar ▾» que abre el menú con las dos vías. Antes eran dos
 * botones sueltos en cada casilla (y a 44 px con el dedo, los dos a la vez): la
 * rejilla perdía densidad para ofrecer algo que se elige una vez por copia. Con
 * un solo disparador la casilla vuelve a medir lo que mide su entreno, y las dos
 * vías siguen a un toque.
 *
 * El feedback («Copiado ✓» / «No se pudo copiar») se pinta en el propio
 * disparador, que es lo único que queda a la vista cuando el menú se cierra.
 */
function MenuDeCopia({
  textos,
  copia,
  onCopiar,
}: {
  textos: Record<Via, string>;
  copia: EstadoCopia;
  onCopiar: (via: Via, texto: string) => void;
}) {
  const etiqueta =
    copia?.resultado === "ok"
      ? "Copiado ✓"
      : copia?.resultado === "fallo"
        ? "No se pudo copiar"
        : "Copiar";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="xs"
            // La casilla escribe en 10px: el `xs` de la casa (h-6, text-xs) encima
            // de ella se lee como otro plano. Se ajusta la densidad, no el componente.
            className="h-5 px-1 text-xs font-normal text-muted-foreground pointer-coarse:h-11 pointer-coarse:px-3 hover:text-foreground"
            title="Copia esta casilla al portapapeles (TrainingPeaks o intervals.icu). No guarda nada ni publica nada."
          />
        }
      >
        {etiqueta}
        {copia === null ? <ChevronDown aria-hidden="true" /> : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-40">
        {VIAS.map(({ via, etiqueta: nombre }) => {
          const texto = textos[via];
          const hayTexto = texto.length > 0;
          return (
            <DropdownMenuItem
              key={via}
              disabled={!hayTexto}
              onClick={() => onCopiar(via, texto)}
              title={
                hayTexto
                  ? `Copia esta casilla en formato ${nombre}. No guarda nada ni publica nada: solo la deja en tu portapapeles.`
                  : `Esta casilla no produce texto de ${nombre}.`
              }
            >
              {nombre}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
