"use client";

/**
 * PONERLE TÍTULO A LOS CALENTAMIENTOS — propuesta, nunca escritura silenciosa.
 *
 * Cada fila enseña las tres cosas que hacen falta para juzgar un título: **lo
 * que hay hoy**, **lo que se propone** (editable) y **la pieza**, porque un
 * título no se puede aprobar sin ver de qué habla. Y debajo, de dónde sale.
 *
 * ── EL CANDADO QUE HUBO AQUÍ ────────────────────────────────────────────────
 * 111 de las 112 piezas son del catálogo compartido, y hasta el 2026-08-28 la
 * política de escritura no las dejaba renombrar: salían con candado y sin
 * casilla, porque ofrecer un botón que devolvería «guardado» sin cambiar nada
 * habría sido el error servido como éxito.
 *
 * Él lo decidió ese día —*«Hay que poder editar el nombre de los
 * calentamientos»*— y la migración `20260829120000` abrió una puerta que solo
 * escribe el NOMBRE. Ahora el entrenador sí las puede guardar. El candado sigue
 * existiendo para quien no sea entrenador, y entonces se dice igual que antes.
 */

import * as React from "react";
import { AlertTriangle, Loader2, Lock } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  guardarTitulos,
  proponerTitulos,
  type TituloPropuesto,
} from "@/app/(app)/library/warmup-titles-actions";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

interface Props {
  tipo: "warmup" | "cooldown";
  disciplina: string;
  onClose: () => void;
}

export function TitulosSemanticosDialog({ tipo, disciplina, onClose }: Props) {
  const [cargando, setCargando] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [filas, setFilas] = React.useState<TituloPropuesto[]>([]);
  const [guardables, setGuardables] = React.useState(0);
  const [bloqueadas, setBloqueadas] = React.useState(0);
  const [editado, setEditado] = React.useState<Record<string, string>>({});
  const [marcados, setMarcados] = React.useState<Set<string>>(new Set());
  const [guardando, setGuardando] = React.useState(false);

  React.useEffect(() => {
    let vivo = true;
    proponerTitulos({ tipo, disciplina })
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setFilas(r.titulos);
          setGuardables(r.guardables);
          setBloqueadas(r.bloqueadas);
          // Nada preseleccionado: aprobar es un gesto suyo.
        } else {
          setError(r.error);
        }
      })
      .catch((e: unknown) =>
        vivo
          ? setError(
              e instanceof Error ? e.message : "No se han podido proponer títulos.",
            )
          : undefined,
      )
      .finally(() => (vivo ? setCargando(false) : undefined));
    return () => {
      vivo = false;
    };
  }, [tipo, disciplina]);

  const textoDe = (f: TituloPropuesto) => editado[f.sessionId] ?? f.propuesto ?? "";

  const aGuardar = filas.filter(
    (f) => marcados.has(f.sessionId) && textoDe(f).trim().length >= 3,
  );

  async function guardar() {
    if (aGuardar.length === 0) return;
    setGuardando(true);
    try {
      const r = await guardarTitulos({
        titulos: aGuardar.map((f) => ({
          sessionId: f.sessionId,
          titulo: textoDe(f).trim(),
        })),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const { guardados, fallos } = r.data;
      if (guardados === 0) {
        // Cero guardados NUNCA se anuncia como éxito.
        toast.error(
          `No se ha guardado ninguno. ${fallos[0]?.error ?? "Sin motivo devuelto."}`,
        );
        return;
      }
      if (fallos.length > 0) {
        toast.warning(
          `Guardados ${guardados} de ${aGuardar.length}. No han entrado ${fallos.length}: ${fallos[0]!.error}.`,
        );
      } else {
        toast.success(
          `${guardados} ${guardados === 1 ? "título guardado" : "títulos guardados"}.`,
        );
      }
      onClose();
    } catch (e) {
      toast.error(mensajeParaElCoach(e, "No se ha podido guardar"));
    } finally {
      setGuardando(false);
    }
  }

  const conPropuesta = filas.filter((f) => f.propuesto != null);

  /**
   * TÍTULOS QUE SE REPITEN. No se esconden ni se numeran: dos piezas con el
   * mismo título es un HECHO sobre esas piezas —son de la misma forma— y
   * ponerles «(2)» detrás sería fabricar una diferencia que no existe. Se dice
   * cuántos, y él decide si las quiere distintas o si de verdad son la misma.
   */
  const repetidos = React.useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const f of conPropuesta) {
      const t = (editado[f.sessionId] ?? f.propuesto ?? "").trim().toLowerCase();
      if (t) cuenta.set(t, (cuenta.get(t) ?? 0) + 1);
    }
    return [...cuenta.values()].filter((n) => n > 1).reduce((a, b) => a + b, 0);
  }, [conPropuesta, editado]);
  const sinPropuesta = filas.filter((f) => f.propuesto == null && !f.nombreEsSuyo);
  const suyos = filas.filter((f) => f.nombreEsSuyo);

  return (
    <Dialog open onOpenChange={(o) => (!o && !guardando ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-3 overflow-hidden pointer-coarse:overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Ponerle título a estos calentamientos</DialogTitle>
          <DialogDescription>
            El título dice de qué va la pieza —qué prepara, qué técnica trabaja,
            con qué material y hasta dónde activa—, no cuánto mide: el volumen y
            el número de series ya están en la ficha.
          </DialogDescription>
        </DialogHeader>

        {cargando ? (
          <p className="flex items-center gap-2 px-1 py-8 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Leyendo tus piezas y componiendo títulos…
          </p>
        ) : error ? (
          <p
            role="alert"
            className="rounded border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : (
          <>
            {/* EL CANDADO, DICHO ARRIBA Y UNA SOLA VEZ. */}
            {bloqueadas > 0 ? (
              <p className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
                <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  <strong className="font-semibold tabular-nums">{bloqueadas}</strong>{" "}
                  de estas piezas son del catálogo compartido y solo el
                  entrenador puede renombrarlas. Se proponen y se pueden leer y
                  copiar, pero no llevan casilla: un botón que dijera «guardado»
                  sin cambiar nada sería peor que no tenerlo.
                </span>
              </p>
            ) : null}

            {repetidos > 1 ? (
              <p className="text-xs text-muted-foreground">
                <span className="tabular-nums text-foreground">{repetidos}</span>{" "}
                de estas piezas comparten título con otra: por lo que tienen
                escrito son de la misma forma. No les pongo un número detrás para
                separarlas — eso fabricaría una diferencia que no existe. Si son
                distintas, la diferencia está en algo que aún no sé leer.
              </p>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {conPropuesta.length === 0 ? (
                <p className="rounded border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                  No hay ninguna pieza a la que se le pueda proponer un título
                  con lo que tiene escrito.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {conPropuesta.map((f) => {
                    const marcado = marcados.has(f.sessionId);
                    return (
                      <li
                        key={f.sessionId}
                        className={cn(
                          "rounded-lg border px-3 py-2",
                          f.bloqueadaPorPermisos
                            ? "border-dashed border-border opacity-80"
                            : marcado
                              ? "border-primary bg-primary/5"
                              : "border-border",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          {f.bloqueadaPorPermisos ? (
                            <Lock
                              aria-label="Del catálogo compartido: no se puede guardar"
                              className="size-3.5 shrink-0 text-muted-foreground"
                            />
                          ) : (
                            <input
                              type="checkbox"
                              checked={marcado}
                              disabled={guardando}
                              onChange={() =>
                                setMarcados((prev) => {
                                  const s = new Set(prev);
                                  if (s.has(f.sessionId)) s.delete(f.sessionId);
                                  else s.add(f.sessionId);
                                  return s;
                                })
                              }
                              aria-label={`Aprobar el título «${textoDe(f)}»`}
                            />
                          )}
                          <Input
                            value={textoDe(f)}
                            onChange={(e) =>
                              setEditado((m) => ({
                                ...m,
                                [f.sessionId]: e.target.value,
                              }))
                            }
                            aria-label="Título propuesto"
                            className="h-8 flex-1"
                          />
                        </div>

                        {/* LA PIEZA, para poder juzgar el título con ella delante. */}
                        <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap font-mono text-[11px] leading-snug text-foreground/70">
                          {f.series.filter(Boolean).join(" · ")}
                        </p>

                        <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                          Hoy dice: <span className="font-mono">{f.nombreActual}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                          {f.porQue}
                        </p>
                        {f.noReconocido.length > 0 ? (
                          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                            Siglas tuyas que no sé traducir y por eso no entran en
                            el título:{" "}
                            <span className="font-mono">
                              {f.noReconocido.join(", ")}
                            </span>
                            .
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* LO QUE ME NIEGO A NOMBRAR — se dice, no se esconde. */}
              {sinPropuesta.length > 0 ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-muted-foreground">
                    {sinPropuesta.length}{" "}
                    {sinPropuesta.length === 1
                      ? "pieza a la que no le pongo título"
                      : "piezas a las que no les pongo título"}
                  </summary>
                  <ul className="mt-1 flex flex-col gap-1 pl-3">
                    {sinPropuesta.map((f) => (
                      <li key={f.sessionId} className="text-[11px] text-muted-foreground">
                        <span className="font-mono">
                          {f.series.filter(Boolean).join(" · ") || "sin contenido"}
                        </span>
                        {" — "}
                        {f.porQue}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}

              {suyos.length > 0 ? (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {suyos.length}{" "}
                  {suyos.length === 1
                    ? "pieza ya tiene un nombre que escribiste tú y no se toca"
                    : "piezas ya tienen un nombre que escribiste tú y no se tocan"}
                  .
                </p>
              ) : null}
            </div>

            {/* ── EL CARTEL, EN EL PIE ── */}
            <DialogFooter className="shrink-0 flex-col items-stretch gap-2 border-t pt-3 sm:flex-col sm:items-stretch">
              <p className="text-sm text-muted-foreground">
                {guardables === 0 ? (
                  <>
                    Hoy no hay ninguna pieza que se pueda renombrar desde aquí:
                    todas las que tienen propuesta son del catálogo compartido.
                  </>
                ) : aGuardar.length === 0 ? (
                  "No has aprobado ningún título."
                ) : (
                  <>
                    Vas a cambiarle el nombre a{" "}
                    <span className="font-medium tabular-nums text-foreground">
                      {aGuardar.length}
                    </span>{" "}
                    {aGuardar.length === 1 ? "pieza" : "piezas"}. El nombre viejo se
                    pierde: para volver atrás tendrías que reescribirlo a mano.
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
                  Cerrar
                </Button>
                {/* NUNCA UN BOTÓN QUE YA SE SABE QUE NO PUEDE FUNCIONAR: si no
                    hay ni una guardable, no se pinta el botón — se explica
                    arriba por qué. */}
                {guardables > 0 ? (
                  <Button
                    type="button"
                    disabled={aGuardar.length === 0 || guardando}
                    onClick={() => void guardar()}
                  >
                    {guardando ? (
                      <Loader2 aria-hidden className="size-4 animate-spin" />
                    ) : null}
                    {guardando ? "Guardando…" : "Guardar los títulos"}
                  </Button>
                ) : null}
              </div>
            </DialogFooter>
          </>
        )}

        {!cargando && !error && conPropuesta.length === 0 && filas.length > 0 ? (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Ninguna de tus {filas.length} piezas trae señales suficientes para un
            título que la distinga.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
