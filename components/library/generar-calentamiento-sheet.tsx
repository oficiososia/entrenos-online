"use client";

/**
 * GENERAR UN CALENTAMIENTO — la misma hoja en las tres disciplinas, y NO la
 * misma longitud.
 *
 * ── LOS DOS MODOS SON LA MISMA HOJA, NO DOS PRODUCTOS ───────────────────────
 * En natación crece (técnica, material, activación, la banda absoluta). En bici
 * y carrera sale corta, y lo dice en su propia cabecera en vez de disimularlo:
 * él no escribe técnica ni material fuera del agua —0 de 147 salidas de bici,
 * 1 de 228 carreras— y el 75 % de sus salidas de bici no llevan calentamiento
 * escrito. **No se fuerza la simetría**: ahí lo rápido ES lo correcto, y la
 * pantalla lo afirma.
 *
 * ── LOS DOS EMPIEZAN POR LA MISMA PREGUNTA ──────────────────────────────────
 * «¿Delante de qué va?», porque el calentamiento es función de lo que viene
 * detrás. Con el peldaño elegido, la banda, el nivel y la activación salen
 * solos y no hay que teclearlos.
 *
 * ── QUIÉN ESCRIBE ───────────────────────────────────────────────────────────
 * Generar NO escribe: `proposeWarmupsForBlock` solo propone. La única escritura
 * está detrás de «Guardar en biblioteca» (`saveWarmupsToLibrary`), con su
 * cartel diciendo qué va a pasar. Ninguno de los dos se reimplementa aquí.
 */

import * as React from "react";
import { AlertTriangle, Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  peldanosDeLaDisciplina,
  type PeldanoParaGenerar,
} from "@/app/(app)/library/warmup-panel-actions";
import { proposeWarmupsForBlock } from "@/app/(app)/library/warmup-proposal-actions";
import { saveWarmupsToLibrary } from "@/app/(app)/library/warmup-save-actions";
import type { PropuestasParaBloque } from "@/lib/library/warmup-proposal-for-block";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

interface Props {
  tipo: "warmup" | "cooldown";
  disciplina: string;
  onClose: () => void;
}

const DISCIPLINAS_CON_DOCTRINA = ["natacion", "ciclismo", "carrera"] as const;
type DisciplinaConDoctrina = (typeof DISCIPLINAS_CON_DOCTRINA)[number];
function esDisciplinaConDoctrina(c: string): c is DisciplinaConDoctrina {
  return (DISCIPLINAS_CON_DOCTRINA as readonly string[]).includes(c);
}

/**
 * LA CABECERA DE CADA MODO. En bici y carrera dice por qué es más corto, con
 * los números medidos — no se disimula que ahí hay menos que decidir.
 */
const CABECERA: Readonly<Record<DisciplinaConDoctrina, string>> = {
  natacion:
    "Técnica, material, activación y la banda absoluta: en el agua tienes las cuatro cosas y todas se deciden.",
  ciclismo:
    "Aquí no hay técnica ni material: no los escribes — 0 de tus 147 salidas de bici. Por eso esto es más corto, y así está bien.",
  carrera:
    "Aquí no hay técnica ni material: no los escribes — 1 de tus 228 carreras. Por eso esto es más corto, y así está bien.",
};

function cantidad(v: number | null, measure: "meters" | "seconds"): string {
  if (v == null) return "—";
  return measure === "meters" ? formatVolume(v) : formatDuration(v);
}

export function GenerarCalentamientoSheet({ tipo, disciplina, onClose }: Props) {
  const [peldanos, setPeldanos] = React.useState<PeldanoParaGenerar[] | null>(null);
  const [errorPeldanos, setErrorPeldanos] = React.useState<string | null>(null);
  const [busqueda, setBusqueda] = React.useState("");
  const [elegido, setElegido] = React.useState<PeldanoParaGenerar | null>(null);
  const [generando, setGenerando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [propuestas, setPropuestas] = React.useState<PropuestasParaBloque | null>(
    null,
  );
  const [aceptadas, setAceptadas] = React.useState<Set<string>>(new Set());
  const [colgarEnElPeldano, setColgarEnElPeldano] = React.useState(true);
  const [guardando, setGuardando] = React.useState(false);

  const valida = esDisciplinaConDoctrina(disciplina);

  React.useEffect(() => {
    if (!valida) return;
    let vivo = true;
    peldanosDeLaDisciplina({ disciplina, tipo })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setPeldanos(r.peldanos);
        else setErrorPeldanos(r.error);
      })
      .catch((e: unknown) =>
        vivo
          ? setErrorPeldanos(
              e instanceof Error ? e.message : "No se han podido leer los peldaños.",
            )
          : undefined,
      );
    return () => {
      vivo = false;
    };
  }, [disciplina, tipo, valida]);

  async function generar(p: PeldanoParaGenerar) {
    setElegido(p);
    setGenerando(true);
    setError(null);
    setPropuestas(null);
    setAceptadas(new Set());
    try {
      const r = await proposeWarmupsForBlock({ block_id: p.blockId, count: 2 });
      if (r.ok) {
        setPropuestas(r.data);
        // Nada preseleccionado: aceptar es un gesto suyo.
      } else {
        setError(r.error);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se han podido generar las propuestas.",
      );
    } finally {
      setGenerando(false);
    }
  }

  async function guardar() {
    if (!propuestas || !elegido || !valida) return;
    const elegidas = propuestas.propuestas.filter((p) => aceptadas.has(p.id));
    if (elegidas.length === 0) return;
    setGuardando(true);
    try {
      const r = await saveWarmupsToLibrary({
        discipline_code: disciplina,
        kind: tipo,
        attach_to_block_id: colgarEnElPeldano ? elegido.blockId : null,
        attach_index: 0,
        proposals: elegidas.map((p) => ({
          name: p.etiqueta,
          text: p.texto,
          total_amount: p.cantidad,
          rationale: p.rationale,
        })),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const guardadas = r.data?.saved.length ?? 0;
      if (r.data?.attach_warning) {
        // Se guardó pero no se pudo colgar: se dicen las DOS cosas.
        toast.warning(
          `Guardadas ${guardadas} en la biblioteca, pero no se ha podido colgar en el peldaño: ${r.data.attach_warning}`,
        );
      } else {
        toast.success(
          `Guardadas ${guardadas} ${guardadas === 1 ? "pieza" : "piezas"}${
            colgarEnElPeldano ? ` y colgada en el bloque #${elegido.blockId}` : ""
          }.`,
        );
      }
      onClose();
    } catch (e) {
      toast.error(mensajeParaElCoach(e, "No se ha podido guardar"));
    } finally {
      setGuardando(false);
    }
  }

  const filtrados = React.useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!peldanos) return [];
    if (!q) return peldanos;
    return peldanos.filter((p) =>
      `${p.zona ?? ""} n${p.nivelN ?? ""} ${p.nombre ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [peldanos, busqueda]);

  const nombreTipo = tipo === "warmup" ? "calentamiento" : "vuelta a la calma";

  return (
    <Sheet open onOpenChange={(o) => (!o && !guardando ? onClose() : undefined)}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Generar un {nombreTipo}</SheetTitle>
          <SheetDescription>
            {valida ? CABECERA[disciplina] : null}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {!valida ? (
            <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
              La doctrina de calentamiento está escrita para natación, bici y
              carrera. En esta disciplina no hay de dónde derivar los tamaños, así
              que no se ofrece generar nada.
            </p>
          ) : (
            <>
              {/* ── PASO 1: ¿delante de qué va? ── */}
              {!propuestas && !generando ? (
                <section>
                  <h3 className="mb-1 text-sm font-semibold text-foreground">
                    ¿Delante de qué va?
                  </h3>
                  <p className="mb-2 text-xs text-muted-foreground">
                    Con el peldaño elegido, la banda, el nivel y la activación
                    salen solos: no hay que teclearlos.
                  </p>
                  <Input
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Filtrar por zona o nivel: Z4, N7…"
                    aria-label="Filtrar peldaños"
                    className="mb-2 h-8"
                  />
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
                      Leyendo tus peldaños…
                    </p>
                  ) : filtrados.length === 0 ? (
                    <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
                      {peldanos.length === 0
                        ? "No hay ningún bloque de esta disciplina."
                        : `Ninguno de los ${peldanos.length} coincide.`}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {filtrados.slice(0, 80).map((p) => (
                        <li key={p.blockId}>
                          <button
                            type="button"
                            onClick={() => void generar(p)}
                            className="touch-target flex w-full items-baseline gap-2 rounded border border-border px-2.5 py-1.5 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                          >
                            <span className="font-mono text-xs tabular-nums text-muted-foreground">
                              {p.zona ?? "—"}
                              {p.nivelN != null ? ` · N${p.nivelN}` : ""}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                              {p.nombre?.trim() || "Sin título"}
                            </span>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                              {cantidad(p.mainAmount, p.measure)}
                            </span>
                            {!p.yaTienePieza ? (
                              <span className="shrink-0 text-[11px] text-muted-foreground">
                                sin {tipo === "warmup" ? "calentamiento" : "vuelta"}
                              </span>
                            ) : null}
                          </button>
                        </li>
                      ))}
                      {filtrados.length > 80 ? (
                        <li className="px-1 text-xs text-muted-foreground">
                          …y {filtrados.length - 80} más. Afina el filtro.
                        </li>
                      ) : null}
                    </ul>
                  )}
                </section>
              ) : null}

              {generando ? (
                <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                  Escribiendo propuestas para ese peldaño…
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

              {/* ── PASO 2: las propuestas ── */}
              {propuestas ? (
                <section className="flex flex-col gap-3">
                  <p className="text-xs text-muted-foreground">
                    Peldaño{" "}
                    <span className="text-foreground">
                      {elegido?.zona ?? "—"}
                      {elegido?.nivelN != null ? ` · N${elegido.nivelN}` : ""}
                    </span>
                    {propuestas.banda ? (
                      <>
                        {" "}· banda{" "}
                        {propuestas.banda.min.toLocaleString("es-ES")}–
                        {propuestas.banda.max.toLocaleString("es-ES")}
                        {propuestas.measure === "meters" ? " m" : " s"}, objetivo{" "}
                        {propuestas.objetivo?.toLocaleString("es-ES") ?? "—"}
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setPropuestas(null);
                        setElegido(null);
                      }}
                      className="touch-target ml-2 font-medium text-primary underline-offset-2 hover:underline"
                    >
                      Otro peldaño
                    </button>
                  </p>

                  {propuestas.status !== "ok" ? (
                    <p className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <span>
                        {propuestas.question ??
                          "Falta algo del peldaño para poder derivar el tamaño."}
                      </span>
                    </p>
                  ) : null}

                  {/* Los avisos suben TAL CUAL, incluidos los feos: un aviso
                      que no se pinta es un aviso que no existe. */}
                  {propuestas.warnings.length > 0 ? (
                    <ul className="list-disc pl-5 text-xs text-muted-foreground">
                      {propuestas.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  ) : null}

                  {propuestas.propuestas.length === 0 ? (
                    <p className="rounded border border-dashed px-3 py-4 text-sm text-muted-foreground">
                      No ha salido ninguna propuesta para ese peldaño.
                    </p>
                  ) : (
                    propuestas.propuestas.map((p) => {
                      const marcada = aceptadas.has(p.id);
                      return (
                        <label
                          key={p.id}
                          className={cn(
                            "touch-target flex cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2",
                            marcada
                              ? "border-primary bg-primary/5"
                              : "border-border hover:bg-muted/30",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={marcada}
                              onChange={() =>
                                setAceptadas((prev) => {
                                  const s = new Set(prev);
                                  if (s.has(p.id)) s.delete(p.id);
                                  else s.add(p.id);
                                  return s;
                                })
                              }
                            />
                            <span className="text-sm font-medium text-foreground">
                              {p.etiqueta}
                            </span>
                            <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
                              {cantidad(p.cantidad, propuestas.measure ?? "meters")}
                            </span>
                          </span>
                          <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-snug text-foreground/85">
                            {p.texto}
                          </pre>
                          {p.rationale ? (
                            <span className="text-xs text-muted-foreground">
                              {p.rationale}
                            </span>
                          ) : null}
                          {p.warnings.length > 0 ? (
                            <ul className="list-disc pl-5 text-[11px] text-amber-700 dark:text-amber-400">
                              {p.warnings.map((w) => (
                                <li key={w}>{w}</li>
                              ))}
                            </ul>
                          ) : null}
                        </label>
                      );
                    })
                  )}

                  {/* ── EL CARTEL, antes del botón ── */}
                  {propuestas.propuestas.length > 0 ? (
                    <div className="sticky bottom-0 flex flex-col gap-2 border-t bg-background pt-3">
                      <label className="touch-target flex items-center gap-2 text-sm text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={colgarEnElPeldano}
                          onChange={(e) => setColgarEnElPeldano(e.target.checked)}
                        />
                        Colgar la primera en el peldaño {elegido?.zona}
                        {elegido?.nivelN != null ? ` · N${elegido.nivelN}` : ""}
                      </label>
                      <p className="text-sm text-muted-foreground">
                        {aceptadas.size === 0 ? (
                          "No has aceptado ninguna."
                        ) : (
                          <>
                            Vas a guardar{" "}
                            <span className="font-medium tabular-nums text-foreground">
                              {aceptadas.size}
                            </span>{" "}
                            {aceptadas.size === 1 ? "pieza nueva" : "piezas nuevas"}{" "}
                            en tu biblioteca
                            {colgarEnElPeldano ? (
                              <>
                                , y la primera se pondrá en ese bloque
                                {elegido?.esCanonico
                                  ? " —que es del catálogo compartido: cambia lo que verás en todos los planes que lo usen—"
                                  : ""}
                              </>
                            ) : null}
                            . Para deshacerlo tendrías que borrar la pieza y quitarla
                            del bloque a mano.
                          </>
                        )}
                      </p>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={guardando}
                          onClick={onClose}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          disabled={aceptadas.size === 0 || guardando}
                          onClick={() => void guardar()}
                        >
                          {guardando ? (
                            <Loader2 aria-hidden className="size-4 animate-spin" />
                          ) : (
                            <Wand2 aria-hidden className="size-4" />
                          )}
                          {guardando ? "Guardando…" : "Guardar en biblioteca"}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
