"use client";

/**
 * LAS TRES VARIANTES, COMO MATRIZ — el argumento entero en un vistazo.
 *
 * Lo que hay que entender no es que existan tres tamaños: es que **las tres
 * llevan las mismas cosas**, y que lo que cambia es CUÁNTO, no QUÉ. Eso no se
 * explica con tres tarjetas sueltas; se explica con una matriz de partes ×
 * variantes, con la media en el centro, con peso, y rotulada «la referencia».
 *
 * ── EL MOTOR YA EXISTÍA, Y NADIE LO LLAMABA ─────────────────────────────────
 * `construirVariantesConAgente` (`lib/library/warmup-variants-por-agente.ts`)
 * estaba entero y probado, y sus únicos llamantes eran su test y un script de
 * evaluación. Aquí no se reimplementa ni un número: esta pantalla lo invoca y
 * pinta lo que devuelve.
 *
 * ── POR QUÉ HAY QUE ELEGIR UN PELDAÑO ANTES ─────────────────────────────────
 * El calentamiento es función de lo que viene detrás: la banda, el nivel y si
 * pide activación salen del bloque, no de la pieza. Sin peldaño no hay tamaños
 * que derivar, así que se pregunta primero — y no se inventa un peldaño por
 * defecto, que sería fabricar la decisión.
 *
 * ── LO QUE NO SE PINTA, Y POR QUÉ ───────────────────────────────────────────
 * El reparto entre partes NO es el mismo en las tres variantes: cada columna
 * lleva SU cuota medida sobre lo que el agente ha escrito. Pintar bajo las tres
 * la cuota de una sola sería servir una parte como si fuera el todo — el mismo
 * defecto de las 2.414 casillas y del «1 m» sobre una escalera de 48 minutos.
 */

import * as React from "react";
import { AlertTriangle, Loader2, Sparkles } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatDuration, formatNumber, formatVolume } from "@/lib/format";
import {
  bloquesParaLaPieza,
  construirLasTresVariantes,
  type BloqueParaLaPieza,
} from "@/app/(app)/library/warmup-panel-actions";
import {
  declararEleccion,
  LAS_CUATRO_COSAS,
  type CosaDelCalentamiento,
} from "@/lib/library/warmup-variants";
import type { ResultadoVariantesConAgente } from "@/lib/library/warmup-variants-por-agente";
import {
  nombreDeLaPieza,
  type PiezaDelEstante,
} from "@/lib/library/estantes-de-calentamiento";

interface Props {
  pieza: PiezaDelEstante;
  onClose: () => void;
}

/** Las cuatro cosas, en su idioma y en el orden en que él las escribe. */
const NOMBRE_DE_LA_COSA: Readonly<Record<CosaDelCalentamiento, string>> = {
  rodaje: "Preparación",
  tecnica: "Técnica",
  volumen: "Volumen",
  activacion: "Activación",
};

const SIN_CLASIFICAR = "sin_clasificar" as const;
type FilaDeLaMatriz = CosaDelCalentamiento | typeof SIN_CLASIFICAR;

function cantidadEnTexto(v: number | null, unidad: "m" | "s"): string {
  if (v == null) return "—";
  return unidad === "m" ? formatVolume(v) : formatDuration(v);
}

export function TresVariantesDialog({ pieza, onClose }: Props) {
  const [bloques, setBloques] = React.useState<BloqueParaLaPieza[] | null>(null);
  const [errorBloques, setErrorBloques] = React.useState<string | null>(null);
  const [elegido, setElegido] = React.useState<BloqueParaLaPieza | null>(null);
  const [construyendo, setConstruyendo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [resultado, setResultado] =
    React.useState<ResultadoVariantesConAgente | null>(null);
  const [motivos, setMotivos] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    let vivo = true;
    bloquesParaLaPieza({ sessionId: pieza.id, tipo: "warmup" })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setBloques(r.bloques);
        else setErrorBloques(r.error);
      })
      .catch((e: unknown) =>
        vivo
          ? setErrorBloques(
              e instanceof Error ? e.message : "No se han podido leer los bloques.",
            )
          : undefined,
      );
    return () => {
      vivo = false;
    };
  }, [pieza.id]);

  async function construir(b: BloqueParaLaPieza) {
    setElegido(b);
    setConstruyendo(true);
    setError(null);
    setResultado(null);
    try {
      const r = await construirLasTresVariantes({
        sessionId: pieza.id,
        blockId: b.blockId,
      });
      if (r.ok) setResultado(r.data);
      else setError(r.error);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se han podido construir las variantes.",
      );
    } finally {
      setConstruyendo(false);
    }
  }

  const nombre = nombreDeLaPieza(pieza.nombreGuardado, pieza.series);

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[88vh] gap-3 overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Las tres variantes de este calentamiento</DialogTitle>
          <DialogDescription>
            {nombre.esSuyo && nombre.texto ? `${nombre.texto} · ` : ""}
            {pieza.series.length}{" "}
            {pieza.series.length === 1 ? "serie" : "series"}. Las tres llevan las
            mismas cosas; lo que cambia es cuánto, no qué.
          </DialogDescription>
        </DialogHeader>

        {/* ── PASO 1: ¿delante de qué va? ── */}
        {!resultado && !construyendo ? (
          <section>
            <h3 className="mb-1 text-sm font-semibold text-foreground">
              ¿Delante de qué va?
            </h3>
            <p className="mb-2 text-xs text-muted-foreground">
              La banda, el nivel y si pide activación salen del peldaño, no de la
              pieza. Sin peldaño no hay tres tamaños que derivar.
            </p>
            {errorBloques ? (
              <p
                role="alert"
                className="rounded border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                {errorBloques}
              </p>
            ) : bloques == null ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin" />
                Buscando peldaños…
              </p>
            ) : bloques.length === 0 ? (
              <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
                Ningún bloque de su disciplina puede recibir esta pieza, así que
                no hay peldaño del que sacar la banda.
              </p>
            ) : (
              <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
                {bloques.slice(0, 60).map((b) => (
                  <li key={b.blockId}>
                    <button
                      type="button"
                      onClick={() => void construir(b)}
                      className="touch-target flex w-full items-baseline gap-2 rounded border border-border px-2.5 py-1.5 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                    >
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {b.zona ?? "—"}
                        {b.nivelN != null ? ` · N${b.nivelN}` : ""}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {b.nombre?.trim() || "Sin título"}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {b.grupo === "llevan_esta"
                          ? "ya la lleva"
                          : b.grupo === "sin_pieza"
                            ? "sin calentamiento"
                            : "lleva otro"}
                      </span>
                    </button>
                  </li>
                ))}
                {bloques.length > 60 ? (
                  <li className="px-1 text-xs text-muted-foreground">
                    …y {bloques.length - 60} más. Los primeros son los que están
                    sin nada.
                  </li>
                ) : null}
              </ul>
            )}
          </section>
        ) : null}

        {construyendo ? (
          <p className="flex items-center gap-2 px-1 py-8 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Construyendo las tres a partir de tus series…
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

        {/* ── PASO 2: LA MATRIZ ── */}
        {resultado ? (
          <Matriz
            resultado={resultado}
            bloque={elegido}
            motivos={motivos}
            setMotivos={setMotivos}
            onOtroPeldano={() => {
              setResultado(null);
              setElegido(null);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* ========================================================================== */
/* La matriz                                                                  */
/* ========================================================================== */

function Matriz({
  resultado,
  bloque,
  motivos,
  setMotivos,
  onOtroPeldano,
}: {
  resultado: ResultadoVariantesConAgente;
  bloque: BloqueParaLaPieza | null;
  motivos: Record<string, string>;
  setMotivos: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onOtroPeldano: () => void;
}) {
  const unidad = resultado.unidad;

  if (resultado.status === "sin_banda") {
    return (
      <div className="rounded border border-amber-500/40 bg-amber-500/5 px-3 py-3 text-sm text-amber-700 dark:text-amber-400">
        <p className="flex items-start gap-2">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {resultado.question ??
              "No hay banda de la que derivar los tres tamaños, así que no se han pedido."}
          </span>
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={onOtroPeldano}
        >
          Probar con otro peldaño
        </Button>
      </div>
    );
  }

  // Las filas: agrupa las partes de cada variante por la cosa que nombran.
  // Solo se pintan las filas que EXISTEN — pintar una fila «Volumen» siempre
  // vacía diría que el volumen no sobrevive, que es justo lo contrario de lo
  // que la matriz demuestra. Ver la nota bajo la tabla.
  const filasPresentes = new Set<FilaDeLaMatriz>();
  for (const v of resultado.variantes) {
    for (const p of v.partes?.partes ?? []) {
      filasPresentes.add(p.cosa ?? SIN_CLASIFICAR);
    }
  }
  const filas: FilaDeLaMatriz[] = [
    ...LAS_CUATRO_COSAS.filter((c) => filasPresentes.has(c)),
    ...(filasPresentes.has(SIN_CLASIFICAR) ? [SIN_CLASIFICAR as FilaDeLaMatriz] : []),
  ];

  /** Suma de una fila para una variante: cantidad servida y cuota. */
  function celda(tamano: string, fila: FilaDeLaMatriz) {
    const v = resultado.variantes.find((x) => x.tamano === tamano);
    const partes = (v?.partes?.partes ?? []).filter(
      (p) => (p.cosa ?? SIN_CLASIFICAR) === fila,
    );
    if (partes.length === 0) return null;
    let cantidad: number | null = null;
    let cuota: number | null = null;
    let desaparecida = false;
    for (const p of partes) {
      if (p.cantidadDespues != null) cantidad = (cantidad ?? 0) + p.cantidadDespues;
      if (p.cuotaDespues != null) cuota = (cuota ?? 0) + p.cuotaDespues;
      if (p.descendientes === 0) desaparecida = true;
    }
    return { cantidad, cuota, desaparecida, n: partes.length };
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Cabecera de contexto: de dónde salen los tamaños. */}
      <p className="text-xs text-muted-foreground">
        Peldaño{" "}
        <span className="text-foreground">
          {bloque?.zona ?? "—"}
          {bloque?.nivelN != null ? ` · N${bloque.nivelN}` : ""}
        </span>
        {resultado.banda ? (
          <>
            {" "}· banda {resultado.banda.min.toLocaleString("es-ES")}–
            {resultado.banda.max.toLocaleString("es-ES")} {unidad}, objetivo{" "}
            {resultado.objetivoDelPeldano?.toLocaleString("es-ES") ?? "—"} {unidad}{" "}
            (factor de nivel ×
            {formatNumber(resultado.factorNivel, 2)})
          </>
        ) : null}
        <button
          type="button"
          onClick={onOtroPeldano}
          className="touch-target ml-2 font-medium text-primary underline-offset-2 hover:underline"
        >
          Otro peldaño
        </button>
      </p>

      {/* ── LA MATRIZ ── */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-32 px-2 py-1.5 text-left text-xs font-semibold text-muted-foreground">
                Parte
              </th>
              {resultado.variantes.map((v) => (
                <th
                  key={v.tamano}
                  className={cn(
                    "px-2 py-1.5 text-left align-bottom",
                    v.papel === "referencia"
                      ? "bg-muted/60"
                      : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "block text-sm",
                      v.papel === "referencia"
                        ? "font-semibold text-foreground"
                        : "font-medium",
                    )}
                  >
                    {v.etiqueta}
                  </span>
                  {/* LA MEDIA NO ES UNA DE TRES OPCIONES. */}
                  <span className="block text-[11px] font-normal">
                    {v.papel === "referencia" ? "la referencia" : "excepción"}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={fila} className="border-t border-border">
                <th className="px-2 py-1.5 text-left text-sm font-normal text-foreground">
                  {fila === SIN_CLASIFICAR
                    ? "Sin clasificar"
                    : NOMBRE_DE_LA_COSA[fila]}
                </th>
                {resultado.variantes.map((v) => {
                  const c = celda(v.tamano, fila);
                  return (
                    <td
                      key={v.tamano}
                      className={cn(
                        "px-2 py-1.5 font-mono text-xs tabular-nums",
                        v.papel === "referencia"
                          ? "bg-muted/40 text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {c == null ? (
                        "—"
                      ) : c.desaparecida && c.cantidad == null ? (
                        <span className="text-destructive">se pierde</span>
                      ) : (
                        <>
                          {cantidadEnTexto(c.cantidad, unidad)}
                          {c.cuota != null ? (
                            <span className="ml-1 opacity-70">
                              {c.cuota.toFixed(0)} %
                            </span>
                          ) : null}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="border-t-2 border-border">
              <th className="px-2 py-1.5 text-left text-sm font-semibold text-foreground">
                Total
              </th>
              {resultado.variantes.map((v) => (
                <td
                  key={v.tamano}
                  className={cn(
                    "px-2 py-1.5 font-mono text-sm tabular-nums",
                    v.papel === "referencia"
                      ? "bg-muted/40 font-semibold text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {cantidadEnTexto(v.total, unidad)}
                  {v.minutos != null ? (
                    <span className="ml-1 text-xs opacity-70">
                      {Math.round(v.minutos)}′
                    </span>
                  ) : null}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* EL LÍMITE DEL LECTOR, DICHO. Sin esto la ausencia de una fila
          «Volumen» se leería como «el volumen no sobrevive». */}
      <p className="text-xs text-muted-foreground">
        La lectura nombra rodaje, técnica y activación. Tu volumen no lo separa
        del rodaje, así que no tiene fila propia: es un límite del lector, no de
        la pieza.
      </p>

      {/* ── La frase de la referencia, y el motivo de las excepciones ── */}
      <div className="grid gap-2 md:grid-cols-3">
        {resultado.variantes.map((v) => {
          const esReferencia = v.papel === "referencia";
          const motivo = motivos[v.tamano] ?? "";
          const declarada = declararEleccion({ tamano: v.tamano, motivo });
          return (
            <div
              key={v.tamano}
              className={cn(
                "rounded-lg border px-3 py-2",
                esReferencia
                  ? "border-border bg-muted/40"
                  : "border-dashed border-border",
              )}
            >
              <p
                className={cn(
                  "text-sm",
                  esReferencia
                    ? "font-semibold text-foreground"
                    : "font-medium text-muted-foreground",
                )}
              >
                {v.etiqueta}
              </p>

              {esReferencia ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Es la que repite; si el calentamiento cambia cada día no mide
                  nada.
                </p>
              ) : (
                <>
                  {/* EL REQUISITO ES VISIBLE, no una regla escondida en el
                      código: el campo está a la vista desde el principio. */}
                  <label className="mt-1 block text-xs text-muted-foreground">
                    Motivo (obligatorio)
                    <Input
                      value={motivo}
                      onChange={(e) =>
                        setMotivos((m) => ({ ...m, [v.tamano]: e.target.value }))
                      }
                      placeholder={
                        v.tamano === "larga" ? "fase de volumen" : "fatiga alta"
                      }
                      className="mt-1 h-8"
                    />
                  </label>
                  {declarada.error ? (
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      Sin motivo no se puede elegir: la referencia de este bloque
                      es la media, y salirse de ella sin decir por qué rompe la
                      comparación de fatiga sin que nadie lo vea.
                    </p>
                  ) : null}
                </>
              )}

              {/* El estado del agente, tal cual. Una variante rechazada o
                  inválida se ENSEÑA — no se esconde ni se sirve. */}
              {v.estado !== "construida" ? (
                <p className="mt-1 flex items-start gap-1 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
                  <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
                  <span>
                    {v.estado === "rechazada"
                      ? `Rompe una regla innegociable: ${v.motivoRechazo ?? "sin detalle"}`
                      : v.estado === "invalida"
                        ? `Le falta una parte de tu pieza: ${v.partes?.desaparecidas.join("; ") || "sin detalle"}`
                        : (v.porQueNo ?? "No se ha construido.")}
                  </span>
                </p>
              ) : null}

              {v.texto ? (
                <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[11px] leading-snug text-foreground/80">
                  {v.texto}
                </pre>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Avisos comunes: se pintan enteros, incluidos los feos. */}
      {resultado.avisos.length > 0 ? (
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {resultado.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles aria-hidden className="size-3" />
        Esto no ha escrito nada en el catálogo: es una propuesta.
      </p>
    </div>
  );
}
