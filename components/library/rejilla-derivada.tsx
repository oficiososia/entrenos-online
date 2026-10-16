"use client";

/**
 * LA REJILLA DEL NIVEL — sus peldaños y sus versiones más fáciles y más
 * difíciles, en una tabla densa (`docs/specs/rejilla-derivada/propuesta.md` §3,
 * su decisión del 15-oct, layout A).
 *
 * Filas = sus peldaños del nivel en SU orden (`variation_index`); los de
 * máquina llevan «máquina». Columnas: −vol · −dens · tuyo · +dens · +vol. En
 * cada casilla, la derivada del motor (`derivarNivel`) en su notación; si es
 * igual que otro peldaño suyo, su referencia (`N9·#1`, `#2`) y si no, «nueva».
 * Sin derivada, la casilla queda vacía y muda. Sin leyendas ni explicaciones:
 * es una tabla para él.
 *
 * Tocar (≥44 px) abre «Escribir un entreno», la única puerta, con ese texto,
 * de qué peldaño sale y las demás derivadas de esa columna; nada se guarda si
 * él no guarda. En el modo «Nueva progresión», tocar lo que ya es un peldaño
 * guardado (su casilla «tuyo», o una derivada que coincide con uno suyo) lo
 * encadena; tocar una «nueva» abre la puerta de escribir, y una vez guardada es
 * una fila más que se puede encadenar.
 *
 * Las filas de máquina que tienen un peldaño suyo encima en su sitio llevan
 * «Rehacer» (P7, `rehacer-maquina-actions.ts`): vista previa en la misma tabla
 * (lo que hay → lo que saldría), rehacer, y «Deshacer». Las que alguna sesión
 * puesta usa llevan «en uso» y ninguna acción.
 *
 * EN EL iPAD (su dispositivo, 1366×1024 apaisado con la barra de 240 px y el
 * copiloto acoplado de 380 px): la tabla mide más que su hueco, así que rueda
 * DENTRO de su propia caja, en las dos direcciones, y la fila de cabeceras y
 * la columna «#» (con su «máquina») se quedan fijas (`sticky`) para no perder
 * qué columna y qué peldaño se está mirando.
 *
 * Sustituye a la matriz aritmética (`cell-matrix-panel.tsx`, retirada el
 * 15-oct con todo su relleno). La montan `cell-levels-screen.tsx` y la ficha
 * del nivel (`app/(app)/library/blocks/[blockId]/page.tsx`).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";
import type { OrigenDelTexto } from "@/components/library/escribir-entreno-panel";
import { leerRejillaDerivada } from "@/app/(app)/library/rejilla-derivada-actions";
import {
  deshacerRehacerMaquina,
  previsualizarRehacerMaquina,
  rehacerPeldanosDeMaquina,
} from "@/app/(app)/library/rehacer-maquina-actions";
import type { EstadoAlRehacer } from "@/lib/library/derivar/maquina";
import {
  CABECERA_DE_COLUMNA,
  COLUMNAS_DE_REJILLA,
  type CasillaDerivada,
  type ColumnaDeRejilla,
  type FilaDeRejilla,
  type RejillaDerivadaVista,
} from "@/lib/library/rejilla-derivada";
import type { EslabonEnConstruccion } from "@/lib/library/progresiones-de-celda";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { cn } from "@/lib/utils";

/** La coordenada del nivel que se pinta. */
export interface CoordenadaDeRejilla {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  objetivoNombre?: string;
  nivel: number;
  /** `workout_blocks.id` del nivel, si existe: el panel de escribir lo usa. */
  blockId: number | null;
}

/** El modo «Nueva progresión», visto desde la tabla. */
export interface ModoDeProgresion {
  activo: boolean;
  /** `workouts.id` → su número en la cadena que está en pantalla. */
  orden: ReadonlyMap<number, number>;
  /** `workouts.id` → en cuántas progresiones guardadas está. */
  huella: ReadonlyMap<number, number>;
  onEncadenar: (e: EslabonEnConstruccion) => void;
}

/** Lo que se toca: una fila y una columna. */
export interface Toque {
  fila: FilaDeRejilla;
  columna: ColumnaDeRejilla;
}

/** Lo que diría «Rehacer» de una fila de máquina (de la vista previa de P7). */
export interface RehacerDeFila {
  estado: EstadoAlRehacer;
  despues: string | null;
}

/** «Rehacer» en la tabla: qué dice cada fila de máquina y cuál se está confirmando. */
export interface RehacerEnTabla {
  porFila: ReadonlyMap<number, RehacerDeFila>;
  confirmando: number | null;
  ocupado: boolean;
  onPedir: (workoutId: number | null) => void;
  onConfirmar: (workoutId: number) => void;
}

/* Fijo dentro del scroll de la tabla: la cabecera arriba, la columna «#» a la izquierda. */
const FIJA_ARRIBA = "sticky top-0 z-20 bg-background";
const FIJA_IZQUIERDA = "sticky left-0 z-10 bg-background";

/* -------------------------------------------------------------------------- */
/* La tabla — solo pinta                                                       */
/* -------------------------------------------------------------------------- */

/** La casilla que va en la tabla: la primera derivada de la columna, o nada. */
function casillaDe(fila: FilaDeRejilla, columna: ColumnaDeRejilla): CasillaDerivada | null {
  if (columna === "tuyo") return null;
  return fila.derivadas[columna][0] ?? null;
}

/** El peldaño guardado que hay detrás de una casilla, si lo hay. */
function peldanoDe(fila: FilaDeRejilla, columna: ColumnaDeRejilla): number | null {
  return columna === "tuyo" ? fila.workout_id : (casillaDe(fila, columna)?.workout_id ?? null);
}

export function TablaDerivada({
  vista,
  modo,
  onTocar,
  rehacer,
}: {
  vista: RejillaDerivadaVista;
  modo?: ModoDeProgresion;
  onTocar: (t: Toque) => void;
  rehacer?: RehacerEnTabla;
}) {
  return (
    <div className="max-h-[calc(100dvh-14rem)] overflow-auto overscroll-contain" data-testid="rejilla-scroll">
      <table
        className="w-full min-w-[48rem] table-fixed border-separate border-spacing-0 text-sm"
        data-testid="rejilla-derivada"
      >
        <colgroup>
          <col className="w-20" />
          {COLUMNAS_DE_REJILLA.map((c) => (
            <col key={c} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(FIJA_ARRIBA, "left-0 z-30 border-b px-2 py-1.5 text-left text-xs font-medium text-muted-foreground")}
            >
              #
            </th>
            {COLUMNAS_DE_REJILLA.map((c) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  FIJA_ARRIBA,
                  "border-b px-2 py-1.5 text-left text-xs font-medium tabular-nums text-muted-foreground",
                  c === "tuyo" && "text-foreground",
                )}
              >
                {CABECERA_DE_COLUMNA[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {vista.filas.map((f) => {
            const r = f.maquina && !modo?.activo ? rehacer?.porFila.get(f.workout_id) : undefined;
            const confirmando = rehacer?.confirmando === f.workout_id && r?.estado === "rehacer";
            return (
              <React.Fragment key={f.workout_id}>
                <tr data-peldano={f.variation_index}>
                  <th
                    scope="row"
                    className={cn(FIJA_IZQUIERDA, "border-b px-2 py-1 text-left align-top text-xs font-medium tabular-nums")}
                  >
                    <span className="block pt-1.5">#{f.variation_index}</span>
                    {f.maquina ? (
                      <span className="mt-0.5 inline-block rounded bg-muted px-1 text-[11px] font-normal text-muted-foreground">
                        máquina
                      </span>
                    ) : null}
                    {r?.estado === "en_uso" ? (
                      <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">en uso</span>
                    ) : null}
                    {r?.estado === "rehacer" && rehacer ? (
                      <button
                        type="button"
                        onClick={() => rehacer.onPedir(confirmando ? null : f.workout_id)}
                        aria-expanded={confirmando}
                        className="mt-1 flex min-h-11 w-full items-center rounded-md px-1 text-left text-[11px] font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        Rehacer
                      </button>
                    ) : null}
                  </th>
                  {COLUMNAS_DE_REJILLA.map((c) => (
                    <Casilla key={c} fila={f} columna={c} modo={modo} onTocar={onTocar} />
                  ))}
                </tr>
                {confirmando && rehacer && r ? (
                  <tr data-rehacer={f.variation_index}>
                    <th scope="row" className={cn(FIJA_IZQUIERDA, "border-b")} />
                    <td colSpan={COLUMNAS_DE_REJILLA.length} className="border-b bg-muted/30 px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-xs text-muted-foreground line-through">{f.texto}</code>
                        <span aria-hidden className="text-xs text-muted-foreground">→</span>
                        <code className="font-mono text-xs font-medium">{r.despues}</code>
                        <span className="ml-auto flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="pointer-coarse:min-h-11"
                            disabled={rehacer.ocupado}
                            onClick={() => rehacer.onPedir(null)}
                          >
                            Cancelar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="pointer-coarse:min-h-11"
                            disabled={rehacer.ocupado}
                            onClick={() => rehacer.onConfirmar(f.workout_id)}
                          >
                            {rehacer.ocupado ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                            Rehacer
                          </Button>
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Casilla({
  fila,
  columna,
  modo,
  onTocar,
}: {
  fila: FilaDeRejilla;
  columna: ColumnaDeRejilla;
  modo?: ModoDeProgresion;
  onTocar: (t: Toque) => void;
}) {
  const esTuyo = columna === "tuyo";
  const d = casillaDe(fila, columna);
  // Vacía y muda: ni texto, ni botón.
  if (!esTuyo && !d) return <td data-columna={columna} className="border-b px-1 py-1 align-top" />;

  const texto = esTuyo ? fila.texto : d!.texto;
  const id = peldanoDe(fila, columna);
  const orden = id != null ? modo?.orden.get(id) : undefined;
  const enAlguna = id != null && (modo?.huella.get(id) ?? 0) > 0;

  return (
    <td data-columna={columna} className={cn("border-b px-1 py-1 align-top", esTuyo && "bg-muted/40")}>
      <button
        type="button"
        onClick={() => onTocar({ fila, columna })}
        aria-label={texto ? undefined : `#${fila.variation_index}`}
        className={cn(
          "relative flex min-h-11 w-full flex-col items-start gap-0.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
          orden != null && "ring-2 ring-foreground/70",
        )}
      >
        <span className={cn("break-words font-mono text-xs leading-snug", esTuyo && "font-medium")}>{texto}</span>
        {d ? (
          d.ref ? (
            <span className="font-mono text-[11px] leading-none text-muted-foreground">{d.ref}</span>
          ) : (
            <span className="rounded bg-sky-500/10 px-1 text-[11px] leading-snug text-sky-800 dark:text-sky-300">
              nueva
            </span>
          )
        ) : null}
        {orden != null ? (
          <span className="absolute right-1 top-1 rounded-full bg-foreground px-1.5 text-[11px] font-medium tabular-nums text-background">
            {orden}
          </span>
        ) : enAlguna ? (
          <span className="absolute right-1 top-1 size-1.5 rounded-full bg-foreground/50" aria-hidden />
        ) : null}
      </button>
    </td>
  );
}

/* -------------------------------------------------------------------------- */
/* La rejilla — lee, pinta y abre la puerta de escribir                         */
/* -------------------------------------------------------------------------- */

type Lectura =
  | { fase: "cargando" }
  | { fase: "lista"; vista: RejillaDerivadaVista }
  | { fase: "error"; mensaje: string };

export function RejillaDerivada({
  coordenada,
  modo,
  onUnidad,
  recarga = 0,
}: {
  coordenada: CoordenadaDeRejilla;
  modo?: ModoDeProgresion;
  /** La unidad del nivel, para quien la necesite (la barra de la progresión). */
  onUnidad?: (u: "m" | "s" | null) => void;
  /** Súbelo desde fuera para releer. */
  recarga?: number;
}) {
  const escribir = useEscribirEntreno();
  const [propia, setPropia] = React.useState(0);
  const { disciplina, zona, objetivo, nivel } = coordenada;

  // Lo leído va con la CLAVE de lo que se pidió: mientras la clave en pantalla
  // no coincide, se está cargando. Así no hace falta poner «cargando» a mano
  // dentro del efecto (y el nivel anterior no se pinta con las cifras viejas).
  const clave = `${disciplina}|${zona}|${objetivo}|${nivel}|${recarga}|${propia}`;
  const [leido, setLeido] = React.useState<{ clave: string; lectura: Lectura } | null>(null);
  React.useEffect(() => {
    let vivo = true;
    leerRejillaDerivada({ discipline_code: disciplina, zone_code: zona, objective_code: objetivo, nivel })
      .then((r) => {
        if (!vivo) return;
        setLeido({
          clave,
          lectura: r.ok ? { fase: "lista", vista: r.data } : { fase: "error", mensaje: r.error },
        });
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        // «La consulta falló» nunca se pinta como «no hay peldaños».
        console.error("[RejillaDerivada] fallo leyendo:", err);
        setLeido({ clave, lectura: { fase: "error", mensaje: "No se ha podido leer el nivel." } });
      });
    return () => {
      vivo = false;
    };
  }, [clave, disciplina, zona, objetivo, nivel]);
  const lectura: Lectura = leido?.clave === clave ? leido.lectura : { fase: "cargando" };

  const unidad = lectura.fase === "lista" ? lectura.vista.unidad : null;
  React.useEffect(() => {
    if (lectura.fase === "lista") onUnidad?.(unidad);
  }, [lectura.fase, unidad, onUnidad]);

  /* ── «Rehacer» los de máquina (P7): la vista previa de la celda ─────── */
  const hayMaquina = lectura.fase === "lista" && lectura.vista.filas.some((f) => f.maquina);
  const claveCelda = `${disciplina}|${zona}|${objetivo}|${recarga}|${propia}`;
  const [plan, setPlan] = React.useState<{ clave: string; porFila: Map<number, RehacerDeFila> } | null>(null);
  const [confirmando, setConfirmando] = React.useState<number | null>(null);
  const [rehaciendo, setRehaciendo] = React.useState(false);
  React.useEffect(() => {
    if (!hayMaquina) return;
    let vivo = true;
    previsualizarRehacerMaquina({ discipline_code: disciplina, zone_code: zona, objective_code: objetivo })
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) {
          // Sin plan no se ofrece «Rehacer»: nunca una acción sobre lo que no se ha podido leer.
          console.error("[RejillaDerivada] sin vista previa de rehacer:", r.error);
          return;
        }
        const porFila = new Map<number, RehacerDeFila>(
          r.data.rehacer.map((p) => [p.workout_id, { estado: p.estado, despues: p.despues }]),
        );
        setPlan({ clave: claveCelda, porFila });
      })
      .catch((err: unknown) => console.error("[RejillaDerivada] sin vista previa de rehacer:", err));
    return () => {
      vivo = false;
    };
  }, [hayMaquina, claveCelda, disciplina, zona, objetivo]);

  const confirmarRehacer = React.useCallback(
    (workoutId: number) => {
      setRehaciendo(true);
      rehacerPeldanosDeMaquina({
        coord: { discipline_code: disciplina, zone_code: zona, objective_code: objetivo },
        workout_ids: [workoutId],
      })
        .then((r) => {
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          const token = r.data;
          if (token.hechas.length === 0) {
            toast.error(token.saltados.some((x) => x.estado === "en_uso") ? "Está en uso: no se rehace." : "No se ha rehecho.");
          } else {
            toast.success("Rehecho.", {
              duration: 15_000,
              action: {
                label: "Deshacer",
                onClick: () => {
                  void deshacerRehacerMaquina(token).then((d) => {
                    if (!d.ok) toast.error(d.error);
                    setPropia((n) => n + 1);
                  });
                },
              },
            });
          }
          setConfirmando(null);
          setPropia((n) => n + 1);
        })
        .catch(() => toast.error("No se ha podido rehacer."))
        .finally(() => setRehaciendo(false));
    },
    [disciplina, zona, objetivo],
  );

  const rehacer: RehacerEnTabla | undefined =
    plan && plan.clave === claveCelda
      ? {
          porFila: plan.porFila,
          confirmando,
          ocupado: rehaciendo,
          onPedir: setConfirmando,
          onConfirmar: confirmarRehacer,
        }
      : undefined;

  const tocar = React.useCallback(
    ({ fila, columna }: Toque) => {
      const d = casillaDe(fila, columna);
      const id = peldanoDe(fila, columna);
      if (modo?.activo && id != null) {
        modo.onEncadenar({
          workoutId: id,
          nivel: columna === "tuyo" || !d ? nivel : (d.nivel_ref ?? nivel),
          texto: columna === "tuyo" ? fila.texto : d!.texto,
          volumen: columna === "tuyo" ? fila.volumen : d!.volumen,
        });
        return;
      }
      const esTuyo = columna === "tuyo";
      // Una derivada tal cual es SUYA (`propuesta`); un peldaño de máquina tal
      // cual sigue siendo de máquina (`maquina`).
      const origen: OrigenDelTexto = esTuyo ? (fila.maquina ? "maquina" : "escrito") : "propuesta";
      escribir?.abrir({
        coordenada: {
          disciplina,
          zona,
          objetivo,
          objetivoNombre: coordenada.objetivoNombre,
          nivel,
          blockId: coordenada.blockId,
        },
        casilla: {
          eje: CABECERA_DE_COLUMNA[columna],
          de: { indice: fila.variation_index, texto: fila.texto },
          delEje: esTuyo ? [] : fila.derivadas[columna].map((x) => x.texto),
          nuevas: esTuyo ? [] : fila.derivadas[columna].filter((x) => !x.ref).map((x) => x.texto),
        },
        texto: esTuyo ? fila.texto : (d?.texto ?? ""),
        origen,
        onGuardado: () => setPropia((n) => n + 1),
      });
    },
    [modo, escribir, disciplina, zona, objetivo, nivel, coordenada.objetivoNombre, coordenada.blockId],
  );

  if (lectura.fase === "cargando") {
    // Al releer el MISMO nivel (tras guardar) se queda la tabla que había hasta
    // que llega la nueva: sin parpadeo y sin perder el sitio.
    const mismoNivel = leido?.clave.startsWith(`${disciplina}|${zona}|${objetivo}|${nivel}|`);
    if (mismoNivel && leido?.lectura.fase === "lista") {
      return <TablaDerivada vista={leido.lectura.vista} modo={modo} onTocar={tocar} rehacer={rehacer} />;
    }
    return (
      <div className="flex min-h-11 items-center px-2" aria-busy="true">
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  }
  if (lectura.fase === "error") {
    return (
      <div className="flex flex-wrap items-center gap-2 px-2" role="alert">
        <p className="text-sm text-destructive">{lectura.mensaje}</p>
        <Button type="button" size="sm" variant="outline" className="pointer-coarse:min-h-11" onClick={() => setPropia((n) => n + 1)}>
          Reintentar
        </Button>
      </div>
    );
  }
  return <TablaDerivada vista={lectura.vista} modo={modo} onTocar={tocar} rehacer={rehacer} />;
}
