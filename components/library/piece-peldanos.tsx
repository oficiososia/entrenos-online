/**
 * CÓMO SE SIRVE ESTA PIEZA EN CADA PELDAÑO — la sección que le faltaba a la
 * ficha de la pieza (`/library/piezas/[sessionId]`).
 *
 * ── La pregunta ─────────────────────────────────────────────────────────────
 * La ficha enseñaba las series de la pieza y a cuántos bloques cuelga, y no
 * decía **nada de niveles**. Pero la fila de `workout_sessions` es UNA y la
 * comparten los diez peldaños de cada familia: lo que el atleta recibe en el N1
 * no tiene por qué ser lo que recibe en el N10. Esto lo dice, y con SU palabra.
 *
 * ── Por qué una fila por TRAMO y no por nivel ───────────────────────────────
 * Doctrina suya: *«no tiene que ser uno para cada nivel, sino igual tres o
 * cuatro saltos solo»*. Y lo medido se queda todavía más corto: de las 145
 * combinaciones pieza×familia con los diez peldaños completos, **136 dan un
 * solo tamaño y 9 dan dos — nunca tres, nunca diez**. Diez filas casi idénticas
 * esconderían justo eso; una fila por tramo lo enseña, y cuando el tramo es
 * único la sección lo dice con todas las letras. El agrupador vive en
 * `lib/library/peldanos-de-una-pieza.ts`, con las cifras y el porqué.
 *
 * ── Y cuando no cuelga de nada ──────────────────────────────────────────────
 * Son **84 de las 112 piezas de hoy**. Un hueco vacío ahí no informa: se dice
 * que ningún bloque la usa y, si consta la banda de su disciplina, si la pieza
 * cabría (la suya de 2.110 m se pasa del techo de 2.100 por 10 metros).
 *
 * ── Qué NO hace ─────────────────────────────────────────────────────────────
 * No consulta nada ni calcula el ajuste: recibe los tramos ya resueltos. Y la
 * lista de series es la MISMA que la ficha del bloque
 * (`components/library/warmup-series-list.tsx`), no una parecida: las dos
 * pantallas contestan la misma pregunta y tienen que contestarla igual.
 */

import Link from "next/link";
import { Layers } from "lucide-react";

import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import {
  WarmupSeriesList,
  type WarmupSeriesPreview,
} from "@/components/library/warmup-series-list";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  encajeEnLaBanda,
  etiquetaDeTramo,
  type TramoDePeldanos,
} from "@/lib/library/peldanos-de-una-pieza";
import { objectiveLabel } from "@/lib/library/types";

/** Una familia de la que cuelga la pieza, con sus tramos ya calculados. */
export interface FamiliaConTramos {
  familyId: string;
  disciplina: string;
  /** `"Z4"`. `null` = no consta, y se dice. */
  zona: string | null;
  /** `"desarrollo_progresion"` — el CÓDIGO; aquí se traduce. */
  objetivo: string | null;
  measure: "meters" | "seconds";
  tramos: TramoDePeldanos[];
  /** `n` → `blockId`, para enlazar a `/library/blocks/{id}`. */
  bloquesPorN: Record<number, number>;
}

export interface PiecePeldanosProps {
  /** Una por cada familia de la que cuelga la pieza. Vacío = pieza huérfana. */
  familias: FamiliaConTramos[];
  /**
   * La pieza entera, EN EL MISMO ORDEN con el que se calcularon los tramos
   * (`session_segments.position` ascendente). El orden es el contrato: los
   * tramos casan sus series por ÍNDICE de este array, no por `position`.
   */
  seriesDeLaPieza: Array<{
    position: number;
    text: string | null;
    amount: number | null;
    swimRole: string | null;
  }>;
  /** La banda de doctrina de la disciplina de la pieza, para el caso huérfano. */
  banda: { min: number; objetivo: number; max: number } | null;
  measurePieza: "meters" | "seconds";
  totalPieza: number | null;
  /**
   * Cuántas coordenadas MÁS usan la pieza y no caben en la lista. Medido el
   * 2026-08-30: la vuelta a la calma de bici/carrera cuelga de 310 bloques
   * repartidos en 35 coordenadas, y pintarlas todas convierte la ficha en un
   * listado ilegible. Se enseñan las que más peldaños tienen —las únicas que
   * pueden decir algo del nivel— y se DICE cuántas quedan fuera, que es
   * distinto de esconderlas.
   */
  familiasNoMostradas?: number;
}

const DISCIPLINAS = new Set<DisciplineCode>(["natacion", "ciclismo", "carrera"]);
function esDisciplina(v: string): v is DisciplineCode {
  return DISCIPLINAS.has(v as DisciplineCode);
}

/** Metros nadando, tiempo fuera del agua. */
function medida(amount: number | null | undefined, measure: "meters" | "seconds") {
  return measure === "meters" ? formatVolume(amount) : formatDuration(amount);
}

/** «los diez peldaños» solo cuando son diez. Contarlos cuesta lo mismo. */
function cuantosPeldanos(n: number): string {
  if (n === 10) return "los diez peldaños";
  if (n === 1) return "su único peldaño";
  return `sus ${n} peldaños`;
}

/**
 * Las series de la pieza ENTERA, marcando las que este tramo no sirve.
 *
 * Se enseñan TODAS a propósito, como en la ficha del bloque: esconder las
 * descartadas ocultaría que la pieza tiene más de lo que ese peldaño usa, y esa
 * diferencia es justo la señal de que ahí le pegaría otra pieza.
 */
function seriesDelTramo(
  tramo: TramoDePeldanos,
  seriesDeLaPieza: PiecePeldanosProps["seriesDeLaPieza"],
): WarmupSeriesPreview[] {
  const motivoPorIndice = new Map(tramo.descartadas.map((d) => [d.index, d.motivo]));
  const servidaPorIndice = new Map(tramo.series.map((s) => [s.index, s]));

  return seriesDeLaPieza.map((s, i) => {
    const servida = servidaPorIndice.get(i);
    return {
      position: s.position,
      // Con la mecánica «bajar dosis» esto es SU notación con los números
      // bajados; el texto que se pinta es el que se sirve, no el de la fila.
      text: servida?.text ?? s.text,
      // Una serie sin medida guardada sigue sin medida: para el cálculo vale
      // cero, y enseñar ese cero como si fuera una medida taparía el hueco.
      amount: s.amount == null ? null : (servida?.amount ?? s.amount),
      swimRole: s.swimRole,
      descartada: motivoPorIndice.has(i),
      motivoDescarte: motivoPorIndice.get(i) ?? null,
    };
  });
}

export function PiecePeldanos({
  familias,
  seriesDeLaPieza,
  banda,
  measurePieza,
  totalPieza,
  familiasNoMostradas = 0,
}: PiecePeldanosProps) {
  return (
    <section aria-label="Cómo se sirve en cada peldaño" className="mt-6">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Cómo se sirve en cada peldaño
      </h2>

      {familias.length === 0 ? (
        <PiezaHuerfana
          banda={banda}
          measurePieza={measurePieza}
          totalPieza={totalPieza}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {familias.map((f) => (
            <FamiliaBloque
              key={f.familyId}
              familia={f}
              seriesDeLaPieza={seriesDeLaPieza}
            />
          ))}
          {familiasNoMostradas > 0 ? (
            <p className="text-xs text-muted-foreground">
              Y {familiasNoMostradas}{" "}
              {familiasNoMostradas === 1
                ? "coordenada más la usa"
                : "coordenadas más la usan"}
              , con menos peldaños cada una. Se enseñan primero las que tienen
              más peldaños, que son las únicas que pueden decir si el nivel
              cambia algo.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}

/* ========================================================================== */
/* La pieza que no cuelga de nada — 84 de 112                                 */
/* ========================================================================== */

function PiezaHuerfana({
  banda,
  measurePieza,
  totalPieza,
}: Pick<PiecePeldanosProps, "banda" | "measurePieza" | "totalPieza">) {
  const encaje = encajeEnLaBanda(totalPieza, banda);

  return (
    <div className="rounded-lg border border-dashed bg-muted/20 px-4 py-3">
      <p className="text-sm text-muted-foreground">
        Ningún bloque la usa: hoy esta pieza no se sirve en ningún peldaño.
      </p>

      {banda && encaje ? (
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {encaje.estado === "se_pasa" ? (
            <>
              Si algún bloque la usara,{" "}
              <span className="font-medium text-amber-700 dark:text-amber-500">
                se pasaría del techo por{" "}
                <span className="font-mono tabular-nums">
                  {medida(encaje.por, measurePieza)}
                </span>
              </span>
              : mide{" "}
              <span className="font-mono tabular-nums text-foreground">
                {medida(totalPieza, measurePieza)}
              </span>{" "}
              y la banda llega hasta{" "}
              <span className="font-mono tabular-nums">
                {medida(banda.max, measurePieza)}
              </span>
              .
            </>
          ) : encaje.estado === "se_queda_corta" ? (
            <>
              Si algún bloque la usara,{" "}
              <span className="font-medium text-amber-700 dark:text-amber-500">
                se quedaría corta por{" "}
                <span className="font-mono tabular-nums">
                  {medida(encaje.por, measurePieza)}
                </span>
              </span>
              : mide{" "}
              <span className="font-mono tabular-nums text-foreground">
                {medida(totalPieza, measurePieza)}
              </span>{" "}
              y la banda empieza en{" "}
              <span className="font-mono tabular-nums">
                {medida(banda.min, measurePieza)}
              </span>
              .
            </>
          ) : (
            <>
              Cabe en la banda: mide{" "}
              <span className="font-mono tabular-nums text-foreground">
                {medida(totalPieza, measurePieza)}
              </span>
              , dentro de{" "}
              <span className="font-mono tabular-nums">
                {medida(banda.min, measurePieza)} –{" "}
                {medida(banda.max, measurePieza)}
              </span>{" "}
              (objetivo{" "}
              <span className="font-mono tabular-nums">
                {medida(banda.objetivo, measurePieza)}
              </span>
              ).
            </>
          )}
        </p>
      ) : null}
    </div>
  );
}

/* ========================================================================== */
/* Una familia, con sus tramos                                                */
/* ========================================================================== */

function FamiliaBloque({
  familia,
  seriesDeLaPieza,
}: {
  familia: FamiliaConTramos;
  seriesDeLaPieza: PiecePeldanosProps["seriesDeLaPieza"];
}) {
  const { tramos, measure } = familia;
  const total = tramos.reduce((acc, t) => acc + t.peldanos.length, 0);
  const objetivo = objectiveLabel(familia.objetivo);

  return (
    <article className="rounded-lg border bg-card px-4 py-3">
      {/* ── La coordenada de la familia: disciplina · zona · objetivo ────── */}
      <header className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {esDisciplina(familia.disciplina) ? (
          <DisciplineBadge code={familia.disciplina} size="sm" />
        ) : (
          <span className="text-xs text-muted-foreground">
            {familia.disciplina}
          </span>
        )}
        <span className="font-mono text-xs tabular-nums text-foreground">
          {familia.zona ?? "sin zona"}
        </span>
        {objetivo ? (
          <span className="text-xs text-muted-foreground">{objetivo}</span>
        ) : null}
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Layers className="size-3" aria-hidden="true" />
          {total} {total === 1 ? "peldaño" : "peldaños"}
        </span>
      </header>

      {/* LA RESPUESTA HONESTA CUANDO NO HAY SALTO, que es la mayoría de las
          veces (136 de 145 medidas). Decirlo es más útil que repetir diez
          filas iguales y dejar que él las compare a ojo. */}
      {tramos.length === 1 ? (
        <p className="mb-2 text-[13px] text-muted-foreground">
          Igual en {cuantosPeldanos(total)}: el nivel no cambia lo que se sirve.
        </p>
      ) : (
        <p className="mb-2 text-[13px] text-muted-foreground">
          Se sirve de {tramos.length} formas distintas a lo largo de{" "}
          {cuantosPeldanos(total)}.
        </p>
      )}

      <div className="flex flex-col gap-3">
        {tramos.map((tramo) => (
          <TramoFila
            key={`${tramo.desdeN}-${tramo.hastaN}`}
            tramo={tramo}
            measure={measure}
            bloquesPorN={familia.bloquesPorN}
            seriesDeLaPieza={seriesDeLaPieza}
          />
        ))}
      </div>
    </article>
  );
}

/* ========================================================================== */
/* Un tramo                                                                   */
/* ========================================================================== */

function TramoFila({
  tramo,
  measure,
  bloquesPorN,
  seriesDeLaPieza,
}: {
  tramo: TramoDePeldanos;
  measure: "meters" | "seconds";
  bloquesPorN: Record<number, number>;
  seriesDeLaPieza: PiecePeldanosProps["seriesDeLaPieza"];
}) {
  // Un bloque cualquiera del tramo, para poder ir a verlo. Se sirven todos
  // igual, así que da igual cuál: el primero.
  const bloque = tramo.peldanos[0]?.blockId ?? bloquesPorN[tramo.desdeN] ?? null;

  return (
    <div className="rounded-md border border-border/60 bg-muted/10 px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-mono text-sm font-medium tabular-nums text-foreground">
          {etiquetaDeTramo(tramo)}
        </span>
        <span className="text-xs text-muted-foreground">se sirve como</span>
        <span className="font-mono text-sm tabular-nums text-foreground">
          {medida(tramo.servido, measure)}
        </span>
        {tramo.servido !== tramo.original ? (
          <span className="text-xs text-muted-foreground">
            (la pieza entera mide{" "}
            <span className="font-mono tabular-nums">
              {medida(tramo.original, measure)}
            </span>
            )
          </span>
        ) : null}
        {bloque != null ? (
          <Link
            href={`/library/blocks/${bloque}`}
            className="ml-auto rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
          >
            ver el bloque #{bloque}
          </Link>
        ) : null}
      </div>

      {/* LAS SEÑALES ACCIONABLES DEL RESOLUTOR. «No encaja» aquí no significa
          que la pieza esté mal: significa que a ESTE peldaño le pegaría otra
          del catálogo, y eso solo sirve si se dice. */}
      {tramo.piezaDemasiadoGrande ? (
        <p className="mt-1 text-xs leading-relaxed text-amber-700 dark:text-amber-500">
          Ni quitándole series baja del techo de este peldaño: aquí le pegaría
          una pieza más pequeña, no ésta recortada.
        </p>
      ) : null}
      {tramo.piezaDemasiadoPequena ? (
        <p className="mt-1 text-xs leading-relaxed text-amber-700 dark:text-amber-500">
          Se queda por debajo del suelo de este peldaño: aquí le pegaría una
          pieza mayor.
        </p>
      ) : null}

      <WarmupSeriesList
        segments={seriesDelTramo(tramo, seriesDeLaPieza)}
        measure={measure}
      />
    </div>
  );
}
