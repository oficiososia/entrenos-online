"use client";

/**
 * CÓMO QUEDA LA SESIÓN — el tiempo total y las montañitas, en formato TP.
 *
 * La pieza sola no dice nada: un calentamiento de 1.200 m puede ser un cuarto
 * de la sesión o la mitad. Lo que el entrenador quiere saber es **en cuánto se
 * le queda la sesión completa** cuando pone esta pieza con ese peldaño, y **qué
 * perfil de zonas le sale** — y las dos cosas son función de lo que hay
 * delante y detrás, no de la pieza.
 *
 * ── POR QUÉ HAY QUE ELEGIR PELDAÑO ANTES ────────────────────────────────────
 * El bloque principal y la vuelta a la calma salen del peldaño, no de la pieza.
 * Sin peldaño no hay sesión que medir, así que se pregunta primero y no se
 * inventa uno por defecto (sería fabricar la decisión). La lista es la MISMA
 * que usa el diálogo de las tres variantes (`peldanosDeLaDisciplina`), para que
 * las dos pantallas no ordenen los peldaños de dos maneras.
 *
 * ── LO QUE NO SE PINTA, Y POR QUÉ ───────────────────────────────────────────
 *  · **Sin total cuando falta una parte.** Si el bloque no tiene vuelta a la
 *    calma, eso no es un cero: es una parte que falta, y la suma de las otras
 *    dos no es «la sesión». Se enseña el hueco y la frase de `porQueNoHayTotal`
 *    tal cual. Es la lección del «1 min» sobre 3.200 m de nado y del «1 m»
 *    sobre una escalera de 48 a 60 minutos.
 *  · **Sin barra de zonas cuando la sesión mezcla unidades.** El reparto por
 *    zona se hace en UNA unidad (metros o tiempo). Si el calentamiento va en
 *    metros y el principal en tiempo, una sola barra pintaría media sesión con
 *    el rótulo de la sesión entera. Se dice en vez de pintarla.
 *  · **El tiempo es del NIVEL, no del atleta.** `avisoDeProcedencia` se pinta
 *    literal, siempre que algo se haya estimado del ritmo.
 *  · **Todos los peldaños del bloque, no el primero.** Un bloque es una
 *    escalera: enseñar el tiempo de un peldaño y llamarlo «el bloque» es el
 *    defecto que ya costó caro. Se listan todos con su total, y el detalle es
 *    del que él elija.
 *
 * NO ESCRIBE NADA: `comoQuedaLaSesion` y `peldanosDeLaDisciplina` solo leen.
 */

import * as React from "react";
import { AlertTriangle, Clock, Loader2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  ZoneSplitBar,
  describeZoneSplit,
  summarizeZoneSplit,
} from "@/components/domain/zone-split-bar";
import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import {
  peldanosDeLaDisciplina,
  type PeldanoParaGenerar,
} from "@/app/(app)/library/warmup-panel-actions";
import {
  comoQuedaLaSesion,
  type ComoQuedaLaSesionData,
  type PeldanoMedido,
  type PerfilDeZonas,
} from "@/app/(app)/library/warmup-session-time-actions";
import {
  CLAVES_DE_PARTE,
  formatSessionDuration,
  type ClaveDeParte,
} from "@/lib/library/tiempo-de-la-sesion";
import {
  nombreDeLaPieza,
  type PiezaDelEstante,
} from "@/lib/library/estantes-de-calentamiento";

interface Props {
  pieza: PiezaDelEstante;
  onClose: () => void;
}

/** Las tres disciplinas con doctrina de calentamiento. */
type Disciplina = "natacion" | "ciclismo" | "carrera";

const DISCIPLINAS: ReadonlyArray<{ code: Disciplina; nombre: string }> = [
  { code: "natacion", nombre: "Natación" },
  { code: "ciclismo", nombre: "Bici" },
  { code: "carrera", nombre: "Carrera" },
];

function esDisciplina(code: string): code is Disciplina {
  return code === "natacion" || code === "ciclismo" || code === "carrera";
}

/** Cómo se nombra cada parte en pantalla. Nunca la clave interna. */
const NOMBRE_DE_PARTE: Readonly<Record<ClaveDeParte, string>> = {
  calentamiento: "Calentamiento",
  principal: "Bloque principal",
  vuelta: "Vuelta a la calma",
};

/** Una dosis en la unidad del reparto. La unidad se dice, no se codifica. */
function dosisEnTexto(v: number, unidad: PerfilDeZonas["unidad"]): string {
  return unidad === "distance_m" ? formatVolume(v) : formatDuration(v);
}

/* ========================================================================== */
/* El diálogo                                                                 */
/* ========================================================================== */

export function ComoQuedaLaSesionDialog({
  pieza,
  onClose,
}: Props): React.JSX.Element {
  // La disciplina de la pieza cuando la declara. Las piezas sin disciplina
  // (`multidisciplina`) salen en los tres estantes, así que no se puede
  // adivinar delante de qué van: se pregunta.
  const deLaPieza = esDisciplina(pieza.discCode) ? pieza.discCode : null;
  const [disciplina, setDisciplina] = React.useState<Disciplina | null>(deLaPieza);

  const [peldanos, setPeldanos] = React.useState<PeldanoParaGenerar[] | null>(null);
  const [errorPeldanos, setErrorPeldanos] = React.useState<string | null>(null);
  const [fallosDeLectura, setFallosDeLectura] = React.useState<string[]>([]);

  const [midiendo, setMidiendo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [datos, setDatos] = React.useState<ComoQuedaLaSesionData | null>(null);
  const [elegido, setElegido] = React.useState<number>(0);

  React.useEffect(() => {
    if (disciplina == null) return;
    // Los estados NO se reinician aquí a propósito: `peldanos` ya nace en
    // `null` y la disciplina se elige como mucho una vez (solo la preguntan las
    // piezas sin disciplina). Poner setState en el cuerpo del efecto encadena
    // renders y el lint de React lo prohíbe.
    let vivo = true;
    peldanosDeLaDisciplina({ disciplina, tipo: pieza.tipo })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setPeldanos(r.peldanos);
          setFallosDeLectura(r.fallosDeLectura);
        } else {
          setErrorPeldanos(r.error);
        }
      })
      .catch((e: unknown) =>
        vivo
          ? setErrorPeldanos(
              e instanceof Error
                ? e.message
                : "No se han podido leer los peldaños.",
            )
          : undefined,
      );
    return () => {
      vivo = false;
    };
  }, [disciplina, pieza.tipo]);

  async function medir(p: PeldanoParaGenerar) {
    setMidiendo(true);
    setError(null);
    setDatos(null);
    setElegido(0);
    try {
      const r = await comoQuedaLaSesion({
        sessionId: pieza.id,
        blockId: p.blockId,
        tipo: pieza.tipo,
      });
      if (r.ok) setDatos(r.data);
      else setError(r.error);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se ha podido medir la sesión.",
      );
    } finally {
      setMidiendo(false);
    }
  }

  const nombre = nombreDeLaPieza(pieza.nombreGuardado, pieza.series);
  const dondeVa =
    pieza.tipo === "warmup"
      ? "Esta pieza va delante"
      : "Esta pieza va detrás, de vuelta a la calma";

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[88vh] gap-3 overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Cómo queda la sesión</DialogTitle>
          <DialogDescription>
            {nombre.esSuyo && nombre.texto ? `${nombre.texto} · ` : ""}
            {pieza.series.length}{" "}
            {pieza.series.length === 1 ? "serie" : "series"}. {dondeVa}: el
            tiempo de la sesión y su perfil de zonas salen de lo que hay al otro
            lado.
          </DialogDescription>
        </DialogHeader>

        {/* ── PASO 0: la disciplina, solo cuando la pieza no la declara ── */}
        {disciplina == null ? (
          <section>
            <h3 className="mb-1 text-sm font-semibold text-foreground">
              ¿De qué disciplina?
            </h3>
            <p className="mb-2 text-xs text-muted-foreground">
              Esta pieza no dice de qué disciplina es, así que sirve para las
              tres. Sin saberlo no se puede buscar el peldaño.
            </p>
            <div className="flex flex-wrap gap-2">
              {DISCIPLINAS.map((d) => (
                <Button
                  key={d.code}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDisciplina(d.code)}
                >
                  {d.nombre}
                </Button>
              ))}
            </div>
          </section>
        ) : null}

        {/* ── PASO 1: ¿delante de qué va? ── */}
        {disciplina != null && !datos && !midiendo ? (
          <section>
            <h3 className="mb-1 text-sm font-semibold text-foreground">
              {pieza.tipo === "warmup"
                ? "¿Delante de qué va?"
                : "¿Detrás de qué va?"}
            </h3>
            <p className="mb-2 text-xs text-muted-foreground">
              El bloque principal y la otra pieza de la sesión salen del peldaño.
              Sin peldaño no hay sesión que medir.
            </p>
            {errorPeldanos ? (
              <p
                role="alert"
                className="rounded border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {errorPeldanos}
              </p>
            ) : peldanos == null ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin" />
                Buscando peldaños…
              </p>
            ) : peldanos.length === 0 ? (
              <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
                No hay ni un peldaño de esa disciplina en el catálogo, así que no
                hay sesión de la que decir cuánto dura.
              </p>
            ) : (
              <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
                {peldanos.slice(0, 60).map((p) => (
                  <li key={p.blockId}>
                    <button
                      type="button"
                      onClick={() => void medir(p)}
                      className="flex w-full items-baseline gap-2 rounded border border-border px-2.5 py-1.5 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {p.zona ?? "—"}
                        {p.nivelN != null ? ` · N${p.nivelN}` : ""}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {p.nombre?.trim() || "Sin título"}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {p.yaTienePieza
                          ? pieza.tipo === "warmup"
                            ? "ya tiene calentamiento"
                            : "ya tiene vuelta"
                          : pieza.tipo === "warmup"
                            ? "sin calentamiento"
                            : "sin vuelta"}
                      </span>
                    </button>
                  </li>
                ))}
                {peldanos.length > 60 ? (
                  <li className="px-1 text-xs text-muted-foreground">
                    …y {peldanos.length - 60} más. Los primeros son los que están
                    sin nada.
                  </li>
                ) : null}
              </ul>
            )}
            {/* Un fallo de lectura se dice; jamás se sirve como «no hay». */}
            {fallosDeLectura.length > 0 ? (
              <ul className="mt-2 list-disc pl-5 text-xs text-destructive">
                {fallosDeLectura.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {midiendo ? (
          <p className="flex items-center gap-2 px-1 py-8 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Componiendo la sesión entera…
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}

        {/* ── PASO 2: la sesión ── */}
        {datos ? (
          <LaSesion
            datos={datos}
            elegido={Math.min(elegido, datos.peldanos.length - 1)}
            onElegir={setElegido}
            onOtroPeldano={() => {
              setDatos(null);
              setError(null);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* ========================================================================== */
/* La sesión medida                                                           */
/* ========================================================================== */

function LaSesion({
  datos,
  elegido,
  onElegir,
  onOtroPeldano,
}: {
  datos: ComoQuedaLaSesionData;
  elegido: number;
  onElegir: (i: number) => void;
  onOtroPeldano: () => void;
}) {
  const peldano = datos.peldanos[elegido];

  return (
    <div className="flex flex-col gap-4">
      {/* De qué peldaño estamos hablando. */}
      <p className="text-xs text-muted-foreground">
        Peldaño{" "}
        <span className="text-foreground">
          {datos.bloque.zona ?? "—"}
          {datos.bloque.nivelN != null ? ` · N${datos.bloque.nivelN}` : ""}
        </span>
        {datos.bloque.nombre?.trim() ? ` · ${datos.bloque.nombre.trim()}` : ""}
        <button
          type="button"
          onClick={onOtroPeldano}
          className="ml-2 font-medium text-primary underline-offset-2 hover:underline"
        >
          Otro peldaño
        </button>
      </p>

      {/* Este bloque no tiene ni un peldaño escrito ni estructura propia. */}
      {peldano == null ? (
        <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
          Este peldaño no tiene ningún bloque principal escrito, así que no hay
          sesión que componer.
        </p>
      ) : (
        <>
          {/* ── LA ESCALERA: todos los peldaños del bloque con su total ── */}
          {datos.peldanos.length > 1 ? (
            <section>
              <h3 className="mb-1 text-sm font-semibold text-foreground">
                Los {datos.peldanos.length} peldaños de este bloque
              </h3>
              <p className="mb-2 text-xs text-muted-foreground">
                El bloque es una escalera: cada peldaño deja la sesión en un
                tiempo distinto. Elige uno para ver su desglose.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] border-collapse text-sm">
                  <thead>
                    <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="w-28 px-2 py-1 text-left font-semibold">
                        Peldaño
                      </th>
                      <th className="px-2 py-1 text-left font-semibold">
                        Tu texto
                      </th>
                      <th className="w-32 px-2 py-1 text-right font-semibold">
                        La sesión
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos.peldanos.map((p, i) => (
                      <tr
                        key={p.workoutId ?? `bloque-${i}`}
                        aria-current={i === elegido ? "true" : undefined}
                        className={cn(
                          "cursor-pointer border-t border-border align-top hover:bg-muted/40",
                          i === elegido ? "bg-muted/60" : null,
                        )}
                        onClick={() => onElegir(i)}
                      >
                        {/* La fila entera es clicable con el ratón, pero el
                            botón es lo que la hace alcanzable con el teclado:
                            un `<tr onClick>` a secas no recibe foco. */}
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => onElegir(i)}
                            className="whitespace-nowrap rounded font-mono text-xs tabular-nums text-muted-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                          >
                            {p.variationIndex != null
                              ? `Peldaño ${p.variationIndex}`
                              : "El bloque"}
                          </button>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="line-clamp-2 whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground/80">
                            {p.textoSuyo?.trim() || "—"}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono text-xs tabular-nums">
                          {p.tiempo.totalSegundos != null ? (
                            <span className="font-semibold text-foreground">
                              {formatSessionDuration(p.tiempo.totalSegundos)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              no se puede dar
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <ElTiempo peldano={peldano} datos={datos} />

          <ElPerfil peldano={peldano} />

          <ElTexto peldano={peldano} datos={datos} />
        </>
      )}

      {/* Avisos comunes: se pintan enteros, incluidos los feos. */}
      {datos.avisos.length > 0 ? (
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {datos.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* El tiempo, con su desglose y su procedencia                                */
/* -------------------------------------------------------------------------- */

function ElTiempo({
  peldano,
  datos,
}: {
  peldano: PeldanoMedido;
  datos: ComoQuedaLaSesionData;
}) {
  const { tiempo } = peldano;
  const faltan = new Set(tiempo.partesQueFaltan);

  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold text-foreground">
        En cuánto se le queda la sesión
      </h3>

      {tiempo.totalSegundos != null ? (
        <p className="flex items-baseline gap-2">
          <Clock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
            {formatSessionDuration(tiempo.totalSegundos)}
          </span>
          <span className="text-xs text-muted-foreground">
            calentamiento + principal + vuelta a la calma
          </span>
        </p>
      ) : (
        /* NUNCA UNA SUMA PARCIAL LLAMADA «LA SESIÓN». El hueco, y su frase. */
        <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{tiempo.porQueNoHayTotal}</span>
        </p>
      )}

      {/* El desglose por parte. Lo que se pudo medir se enseña igual: lo que
          no se puede es sumarlo y llamarlo la sesión. */}
      <dl className="mt-2 grid gap-1 sm:grid-cols-3">
        {CLAVES_DE_PARTE.map((clave) => {
          const parte = tiempo.porParte[clave];
          const falta = faltan.has(clave);
          return (
            <div
              key={clave}
              className="rounded border border-border px-2.5 py-1.5"
            >
              <dt className="text-xs text-muted-foreground">
                {NOMBRE_DE_PARTE[clave]}
              </dt>
              <dd
                className={cn(
                  "font-mono text-sm tabular-nums",
                  falta || parte?.segundos == null
                    ? "text-muted-foreground"
                    : "text-foreground",
                )}
              >
                {falta
                  ? "no está puesta"
                  : parte?.segundos != null
                    ? formatSessionDuration(parte.segundos)
                    : "no se puede medir"}
              </dd>
            </div>
          );
        })}
      </dl>

      {/* REGLA DURA: es el ritmo DEL NIVEL, no el del atleta. Literal. */}
      {tiempo.avisoDeProcedencia ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {tiempo.avisoDeProcedencia}
        </p>
      ) : null}

      {/* La pieza se mide como está escrita, sin el ajuste al peldaño: si no
          se dijera, el tiempo parecería el de lo que se serviría de verdad. */}
      <p className="mt-1 text-xs text-muted-foreground">
        {datos.faltaElCalentamiento || datos.faltaLaVuelta
          ? "La pieza se mide tal como está escrita, sin ajustarla al tamaño del peldaño."
          : "Las piezas se miden tal como están escritas, sin ajustarlas al tamaño del peldaño."}
      </p>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* El perfil de zonas — las montañitas                                        */
/* -------------------------------------------------------------------------- */

function ElPerfil({ peldano }: { peldano: PeldanoMedido }) {
  const { perfil } = peldano;

  if (perfil == null) {
    return (
      <section>
        <h3 className="mb-1 text-sm font-semibold text-foreground">
          El perfil de zonas
        </h3>
        <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{peldano.porQueNoHayPerfil}</span>
        </p>
      </section>
    );
  }

  // La MISMA barra de toda la app: no se dibuja otra. El split se rearma aquí
  // porque un `Map` no viaja por la frontera de la action.
  const split = {
    byZone: new Map(perfil.porZona),
    unknown: perfil.sinZona,
    total: perfil.total,
    unit: perfil.unidad,
  };
  const resumen = summarizeZoneSplit(split);

  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold text-foreground">
        El perfil de zonas
      </h3>
      {/* `barOnly`: los códigos que pinta la barra dejan fuera Z1 a propósito
          (doctrina: Z1 es sostén, y nombrarlo haría «multi-zona» casi todo).
          En una sesión entera de Z1 eso saldría como un «—» que se lee «no hay
          perfil», justo lo contrario de la verdad. Las zonas van debajo, con su
          dosis, que además es lo que él quiere ver. */}
      <div className="flex items-center gap-2">
        <ZoneSplitBar split={split} barOnly />
        <span className="text-xs text-muted-foreground">
          {describeZoneSplit(resumen)}
        </span>
      </div>
      <ul className="mt-2 flex flex-col gap-0.5">
        {resumen.slices.map((s, i) => (
          <li
            key={`${s.zone ?? "sin-zona"}-${i}`}
            className="flex items-baseline gap-2 font-mono text-xs tabular-nums"
          >
            <span className="w-16 shrink-0 text-foreground">
              {s.zone ?? "sin zona"}
            </span>
            <span className="w-24 shrink-0 text-muted-foreground">
              {dosisEnTexto(s.amount, perfil.unidad)}
            </span>
            <span className="text-muted-foreground">{s.pct.toFixed(0)} %</span>
          </li>
        ))}
      </ul>
      {perfil.sinZona > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Lo que sale «sin zona» es dosis que el atleta hace y cuya intensidad no
          está escrita: no se descarta, se enseña.
        </p>
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* El texto en formato TrainingPeaks                                          */
/* -------------------------------------------------------------------------- */

function ElTexto({
  peldano,
  datos,
}: {
  peldano: PeldanoMedido;
  datos: ComoQuedaLaSesionData;
}) {
  const { laps, description } = peldano.tp;

  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold text-foreground">
        En formato TrainingPeaks
      </h3>
      {/* Los dos textos van rotulados con el nombre de SU botón («Copiar
          bloques» / «Copiar descripción»), para que no parezcan uno solo. */}
      <p className="mb-0.5 text-xs text-muted-foreground">Los bloques</p>
      {laps ? (
        <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded border border-border bg-muted/30 px-3 py-2 font-mono text-[11px] leading-snug text-foreground/90">
          {laps}
        </pre>
      ) : (
        <p className="rounded border border-dashed px-3 py-3 text-sm text-muted-foreground">
          No hay estructura que pegar: ni la pieza ni el bloque principal dejan
          nada que copiar.
        </p>
      )}
      {description ? (
        <>
          <p className="mb-0.5 mt-2 text-xs text-muted-foreground">
            La descripción
          </p>
          <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded border border-border px-3 py-2 font-mono text-[11px] leading-snug text-muted-foreground">
            {description}
          </pre>
        </>
      ) : null}
      <div className="mt-2">
        <CopyToTrainingPeaks
          structure={peldano.structure}
          description={peldano.textoSuyo}
          disciplineCode={datos.disciplina}
          warmup={datos.calentamientoTp}
          cooldown={datos.vueltaTp}
        />
      </div>
    </section>
  );
}
