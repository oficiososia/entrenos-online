"use client";

/**
 * COLGAR UNA PIEZA EN SUS BLOQUES — la dirección INVERSA de `/library/reparto`.
 *
 * El reparto va de MUCHOS bloques → muchas piezas: se abre con la tabla del
 * catálogo delante y se decide fila a fila. Aquí se parte de UNA pieza y se
 * pregunta a quién le pega. Es la misma propuesta leída por la otra diagonal,
 * así que se calcula con el MISMO motor (`cargarReparto`, vía
 * `bloquesParaLaPieza`) y se escribe por el MISMO camino (`aplicarReparto`).
 * Ni el veredicto ni la escritura se duplican: si divergieran, el entrenador
 * tendría dos verdades sobre la misma pieza.
 *
 * ── POR QUÉ AQUÍ NO HAY UN SEGUNDO CARTEL ───────────────────────────────────
 * El reparto masivo sí conserva el suyo, y con razón: allí se escriben decenas
 * de filas de golpe. Aquí son tres o cuatro y están a la vista, así que la
 * frase de consecuencia vive en el PIE del propio diálogo, encima del botón,
 * donde se lee antes de pulsarlo. Un modal encima de un modal para tres filas
 * es fricción, no seguridad.
 *
 * Lo que el pie dice siempre, porque es lo que hay que saber antes de escribir:
 * a cuántos bloques, cuántos son del catálogo compartido (y qué implica), y que
 * para deshacerlo hay que ir bloque a bloque.
 */

import * as React from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  bloquesParaLaPieza,
  type BloqueParaLaPieza,
  type GrupoDeBloque,
  type LePega,
} from "@/app/(app)/library/warmup-panel-actions";
import { aplicarReparto } from "@/app/(app)/library/reparto-actions";
import {
  medidaDePieza,
  nombreDeLaPieza,
  type PiezaDelEstante,
} from "@/lib/library/estantes-de-calentamiento";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

interface Props {
  pieza: PiezaDelEstante;
  tipo: "warmup" | "cooldown";
  onClose: () => void;
}

const TITULO_DE_GRUPO: Readonly<Record<GrupoDeBloque, string>> = {
  sin_pieza: "Sin calentamiento",
  llevan_otra: "Ya llevan otro",
  llevan_esta: "Ya llevan este",
};

const TITULO_DE_GRUPO_VUELTA: Readonly<Record<GrupoDeBloque, string>> = {
  sin_pieza: "Sin vuelta a la calma",
  llevan_otra: "Ya llevan otra",
  llevan_esta: "Ya llevan esta",
};

/** «Le pega» en palabras. Sin colores con significado: el texto lo dice. */
const LE_PEGA: Readonly<Record<LePega, string>> = {
  mucho: "Le pega mucho",
  regular: "Le pega regular",
  poco: "Le pega poco",
};

const ORDEN_DE_GRUPO: GrupoDeBloque[] = ["sin_pieza", "llevan_otra", "llevan_esta"];

export function ColgarEnBloquesDialog({ pieza, tipo, onClose }: Props) {
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [fallosDeLectura, setFallosDeLectura] = React.useState<string[]>([]);
  const [bloques, setBloques] = React.useState<BloqueParaLaPieza[]>([]);
  const [marcados, setMarcados] = React.useState<Set<number>>(new Set());
  const [guardando, setGuardando] = React.useState(false);

  // Otra pieza u otro tipo → vuelve a «cargando» (ajuste de estado durante el
  // render; el efecto de abajo solo lee).
  const [lectura, setLectura] = React.useState({ id: pieza.id, tipo });
  if (lectura.id !== pieza.id || lectura.tipo !== tipo) {
    setLectura({ id: pieza.id, tipo });
    setCargando(true);
  }

  React.useEffect(() => {
    let vivo = true;
    bloquesParaLaPieza({ sessionId: pieza.id, tipo })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setBloques(r.bloques);
          setFallosDeLectura(r.fallosDeLectura);
          setError(null);
        } else {
          setError(r.error);
        }
      })
      .catch((e: unknown) =>
        vivo
          ? setError(
              e instanceof Error
                ? e.message
                : "No se han podido leer los bloques.",
            )
          : undefined,
      )
      .finally(() => (vivo ? setCargando(false) : undefined));
    return () => {
      vivo = false;
    };
  }, [pieza.id, tipo]);

  const nombre = nombreDeLaPieza(pieza.nombreGuardado, pieza.series);
  const medida = medidaDePieza(pieza);
  const nombreTipo = tipo === "warmup" ? "calentamiento" : "vuelta a la calma";
  const titulos = tipo === "warmup" ? TITULO_DE_GRUPO : TITULO_DE_GRUPO_VUELTA;

  const aEscribir = React.useMemo(
    () => bloques.filter((b) => marcados.has(b.blockId) && b.grupo !== "llevan_esta"),
    [bloques, marcados],
  );
  const canonicos = aEscribir.filter((b) => b.esCanonico).length;
  const pisando = aEscribir.filter((b) => b.grupo === "llevan_otra").length;

  const alternar = (id: number) =>
    setMarcados((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  async function guardar() {
    if (aEscribir.length === 0) return;
    setGuardando(true);
    try {
      const r = await aplicarReparto({
        kind: tipo,
        asignaciones: aEscribir.map((b) => ({
          blockId: b.blockId,
          sessionId: pieza.id,
        })),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const { aplicados, fallos } = r.data;
      if (fallos.length > 0) {
        // Un fallo parcial se DICE. «Guardado» a secas escondería que 3 de 12
        // no entraron.
        toast.warning(
          `Se han puesto ${aplicados} de ${aEscribir.length}. No han entrado ${fallos.length}: ${fallos
            .slice(0, 3)
            .map((f) => `#${f.blockId} (${f.error})`)
            .join("; ")}${fallos.length > 3 ? "…" : ""}`,
        );
      } else {
        toast.success(
          `Puesto en ${aplicados} ${aplicados === 1 ? "bloque" : "bloques"}.`,
        );
      }
      onClose();
    } catch (e) {
      toast.error(mensajeParaElCoach(e, "No se ha podido guardar"));
    } finally {
      setGuardando(false);
    }
  }

  const porGrupo = ORDEN_DE_GRUPO.map((g) => ({
    grupo: g,
    filas: bloques.filter((b) => b.grupo === g),
  })).filter((x) => x.filas.length > 0);

  return (
    <Dialog open onOpenChange={(o) => (!o && !guardando ? onClose() : undefined)}>
      {/* `flex-col` + `overflow-hidden`: sin esto la lista de 70 bloques
          empujaba el PIE fuera de la pantalla, y el pie es justo donde vive el
          cartel que dice a cuántos bloques afecta y que no se puede deshacer.
          Un cartel que no se ve es un cartel que no existe. */}
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Colgar este {nombreTipo} en sus bloques</DialogTitle>
          <DialogDescription>
            {/* La pieza se identifica por su forma, no por su nombre. */}
            {nombre.esSuyo && nombre.texto ? `${nombre.texto} · ` : ""}
            {pieza.series.length}{" "}
            {pieza.series.length === 1 ? "serie" : "series"}
            {medida.hayMedida
              ? ` · ${
                  medida.metros != null
                    ? formatVolume(medida.metros)
                    : formatDuration(medida.segundos)
                }`
              : " · sin medir"}
          </DialogDescription>
        </DialogHeader>

        {/* SIN MEDIDA NO SE PUEDE COLGAR CON SENTIDO — se dice, y no se
            deshabilita a escondidas: se explica por qué el botón está apagado. */}
        {!medida.hayMedida ? (
          <p className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              Esta pieza no dice cuánto mide, así que ningún bloque puede saber
              cuánto se sirve de ella y no llega al reloj. Se puede colgar igual,
              pero conviene medirla antes.
            </span>
          </p>
        ) : null}

        {cargando ? (
          <p className="flex items-center gap-2 px-1 py-6 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Buscando a qué bloques le pega…
          </p>
        ) : error ? (
          <p
            role="alert"
            className="rounded border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {fallosDeLectura.length > 0 ? (
              <ul
                role="alert"
                className="mb-3 list-disc rounded border border-destructive/50 bg-destructive/5 px-6 py-2 text-sm text-destructive"
              >
                {fallosDeLectura.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : null}

            {porGrupo.length === 0 ? (
              <p className="rounded border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                Ningún bloque de su disciplina puede recibir esta pieza.
              </p>
            ) : (
              porGrupo.map(({ grupo, filas }) => (
                <section key={grupo} className="mb-4">
                  <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">
                    {titulos[grupo]}{" "}
                    <span className="font-mono tabular-nums">{filas.length}</span>
                  </h3>
                  <ul className="flex flex-col gap-1">
                    {filas.map((b) => {
                      const yaLaLleva = b.grupo === "llevan_esta";
                      return (
                        <li key={b.blockId}>
                          <label
                            className={cn(
                              "touch-target flex cursor-pointer items-baseline gap-2 rounded border px-2.5 py-1.5 text-sm",
                              yaLaLleva
                                ? "cursor-default border-dashed opacity-70"
                                : "border-border hover:bg-muted/40",
                            )}
                          >
                            <input
                              type="checkbox"
                              className="mt-0.5"
                              disabled={yaLaLleva || guardando}
                              checked={yaLaLleva || marcados.has(b.blockId)}
                              onChange={() => alternar(b.blockId)}
                            />
                            <span className="font-mono text-xs tabular-nums text-muted-foreground">
                              {b.zona ?? "—"}
                              {b.nivelN != null ? ` · N${b.nivelN}` : ""}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-foreground">
                              {b.nombre?.trim() || "Sin título"}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {LE_PEGA[b.lePega]}
                              {b.motivos.length > 0 ? `: ${b.motivos.join("; ")}` : ""}
                            </span>
                            {b.sirve != null ? (
                              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                                sirve{" "}
                                {b.measure === "meters"
                                  ? formatVolume(b.sirve)
                                  : formatDuration(b.sirve)}
                              </span>
                            ) : null}
                            {b.esCanonico ? (
                              <span className="shrink-0 text-[11px] text-muted-foreground">
                                compartido
                              </span>
                            ) : null}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        )}

        {/* ── EL CARTEL, EN EL PIE. Dice qué va a pasar y si se puede deshacer ── */}
        <DialogFooter className="shrink-0 flex-col items-stretch gap-2 border-t pt-3 sm:flex-col sm:items-stretch">
          <p className="text-sm text-muted-foreground">
            {aEscribir.length === 0 ? (
              "No has marcado ningún bloque que cambie."
            ) : (
              <>
                Vas a ponerle este {nombreTipo} a{" "}
                <span className="font-medium tabular-nums text-foreground">
                  {aEscribir.length}
                </span>{" "}
                {aEscribir.length === 1 ? "bloque" : "bloques"}.{" "}
                {pisando > 0 ? (
                  <>
                    {pisando}{" "}
                    {pisando === 1
                      ? "ya llevaba otro y lo pierde"
                      : "ya llevaban otro y lo pierden"}
                    .{" "}
                  </>
                ) : null}
                {canonicos > 0 ? (
                  <>
                    {canonicos}{" "}
                    {canonicos === 1
                      ? "es del catálogo compartido"
                      : "son del catálogo compartido"}
                    : cambia lo que verás en todos los planes que los usen.{" "}
                  </>
                ) : null}
                Para deshacerlo tendrías que ir bloque a bloque.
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
              disabled={aEscribir.length === 0 || guardando}
              onClick={() => void guardar()}
            >
              {guardando ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : null}
              {guardando ? "Guardando…" : "Sí, ponerlo"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
