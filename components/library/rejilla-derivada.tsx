"use client";

/**
 * LOS PELDAÑOS DEL NIVEL — sus peldaños, como tarjetas, y al abrir una sus
 * versiones más fáciles y más difíciles (−vol · −dens · +dens · +vol).
 *
 * Fase 7 (20-dic, pantalla «Bloque» del mockup): antes era una tabla densa de
 * cinco columnas con las variantes de todos los peldaños a la vez
 * (`docs/specs/rejilla-derivada/propuesta.md` §3, layout A). Ahora cada
 * peldaño es una tarjeta con sus etiquetas (un solo sistema:
 * `lib/library/etiquetas-del-peldano.ts`), su volumen y su texto; tocar el
 * texto la abre y enseña sus cuatro variantes. Una variante que el motor no
 * da no se queda muda: dice por qué (`porQueVacia`, de `rejillaDeNivel`).
 * Lo que es lo mismo que otro peldaño suyo lleva su referencia (`N9·#1`,
 * `#2`); lo demás, «Nuevo».
 *
 * Tocar una variante (o «Editar») abre la ventana «Meter un entreno», la única
 * puerta, con ese texto, de qué peldaño sale y las demás de esa columna; nada
 * se guarda si él no guarda. En el modo «Nueva progresión» las variantes se
 * ven en todas las tarjetas, y tocar lo que ya es un peldaño guardado lo
 * encadena.
 *
 * Los de máquina que tienen un peldaño suyo encima en su sitio llevan
 * «Rehacer» (P7, `rehacer-maquina-actions.ts`): vista previa en la tarjeta
 * (lo que hay → lo que saldría), rehacer, y «Deshacer».
 *
 * La monta `cell-levels-screen.tsx` y la ficha del nivel
 * (`app/(app)/library/blocks/[blockId]/page.tsx`).
 */

import * as React from "react";
import { Transicion } from "@/components/ui/transicion";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";
import type { OrigenDelTexto } from "@/components/library/ventana-entreno/tipos";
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
import { EtiquetaDePeldano } from "@/components/library/etiqueta-del-peldano";
import { etiquetasDelPeldano } from "@/lib/library/etiquetas-del-peldano";
import type { Columna } from "@/lib/library/derivar-nivel";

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

/* -------------------------------------------------------------------------- */
/* Las tarjetas — solo pintan                                                  */
/* -------------------------------------------------------------------------- */

/** La casilla de una columna: la primera derivada, o nada. */
function casillaDe(fila: FilaDeRejilla, columna: ColumnaDeRejilla): CasillaDerivada | null {
  if (columna === "tuyo") return null;
  return fila.derivadas[columna][0] ?? null;
}

/** El peldaño guardado que hay detrás de una casilla, si lo hay. */
function peldanoDe(fila: FilaDeRejilla, columna: ColumnaDeRejilla): number | null {
  return columna === "tuyo" ? fila.workout_id : (casillaDe(fila, columna)?.workout_id ?? null);
}

/** Las cuatro variantes, en el orden en que se leen. */
const VARIANTES = COLUMNAS_DE_REJILLA.filter((c): c is Columna => c !== "tuyo");

function volumenLeible(v: number | null, unidad: "m" | "s" | null): string | null {
  if (v == null || unidad == null) return null;
  return unidad === "m" ? `${Math.round(v)} m` : `${Math.round(v / 60)}’`;
}

/**
 * LOS PELDAÑOS DEL NIVEL, COMO TARJETAS (fase 7, 20-dic; pantalla «Bloque»
 * del mockup). Cada tarjeta es un peldaño con sus etiquetas (Tuyo / De la
 * máquina · En uso · Bloqueado, `etiquetasDelPeldano`), su volumen y su texto.
 * Al abrirla salen sus cuatro variantes (−vol · −dens · +dens · +vol); la que
 * no existe dice por qué (`porQueVacia`). Sustituye a la tabla de cinco
 * columnas (`TablaDerivada`), que enseñaba las variantes de todos a la vez.
 */
export function TarjetasDelNivel({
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
  const [abierta, setAbierta] = React.useState<number | null>(null);
  return (
    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" data-testid="tarjetas-del-nivel">
      {vista.filas.map((f) => (
        // El peldaño VIAJA a su detalle: al abrirlo, la tarjeta crece hasta
        // ocupar las dos columnas y las vecinas se recolocan, todo animado
        // (`update="viaje"`; el cambio va en `startTransition`).
        <Transicion key={f.workout_id} name={`peldano-${f.workout_id}`} update="viaje" share="viaje" default="none">
          <Tarjeta
            fila={f}
            unidad={vista.unidad}
            abierta={abierta === f.workout_id}
            onAbrir={() =>
              React.startTransition(() => setAbierta((a) => (a === f.workout_id ? null : f.workout_id)))
            }
            modo={modo}
            onTocar={onTocar}
            rehacer={rehacer}
          />
        </Transicion>
      ))}
    </ul>
  );
}

function Tarjeta({
  fila: f,
  unidad,
  abierta,
  onAbrir,
  modo,
  onTocar,
  rehacer,
}: {
  fila: FilaDeRejilla;
  unidad: "m" | "s" | null;
  abierta: boolean;
  onAbrir: () => void;
  modo?: ModoDeProgresion;
  onTocar: (t: Toque) => void;
  rehacer?: RehacerEnTabla;
}) {
  const enModo = modo?.activo ?? false;
  const r = f.maquina && !enModo ? rehacer?.porFila.get(f.workout_id) : undefined;
  const confirmando = rehacer?.confirmando === f.workout_id && r?.estado === "rehacer";
  const orden = modo?.orden.get(f.workout_id);
  const enAlguna = (modo?.huella.get(f.workout_id) ?? 0) > 0;
  const volumen = volumenLeible(f.volumen, unidad);

  return (
    <li
      data-peldano={f.variation_index}
      className={cn(
        "relative flex flex-col gap-2 rounded-lg border bg-card p-3",
        abierta && "border-foreground lg:col-span-2",
        orden != null && "ring-2 ring-foreground/70",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs tabular-nums text-muted-foreground">#{f.variation_index}</span>
        {etiquetasDelPeldano({ maquina: f.maquina, enUso: f.en_uso, bloqueado: f.bloqueado }).map((e) => (
          <EtiquetaDePeldano key={e} tipo={e} />
        ))}
        {orden != null ? (
          <span className="rounded-full bg-foreground px-1.5 text-[11px] font-medium tabular-nums text-background">{orden}</span>
        ) : enAlguna ? (
          <span className="size-1.5 rounded-full bg-foreground/50" aria-hidden />
        ) : null}
        <span className="ml-auto flex items-center gap-1">
          {volumen ? <span className="text-xs tabular-nums text-muted-foreground">{volumen}</span> : null}
          {r?.estado === "rehacer" && rehacer ? (
            <button
              type="button"
              onClick={() => rehacer.onPedir(confirmando ? null : f.workout_id)}
              aria-expanded={confirmando}
              className="min-h-11 rounded-md px-2 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              Rehacer
            </button>
          ) : null}
          {!enModo ? (
            <button
              type="button"
              onClick={() => onTocar({ fila: f, columna: "tuyo" })}
              className="min-h-11 rounded-md px-2 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              Editar
            </button>
          ) : null}
        </span>
      </div>

      {/* El texto abre la tarjeta; en el modo progresión, lo encadena. */}
      <button
        type="button"
        onClick={() => (enModo ? onTocar({ fila: f, columna: "tuyo" }) : onAbrir())}
        aria-expanded={enModo ? undefined : abierta}
        aria-label={f.texto ? undefined : `#${f.variation_index}`}
        className="min-h-11 w-full rounded-md px-1 py-1 text-left font-mono text-sm leading-snug break-words hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {f.texto}
      </button>

      {confirmando && rehacer && r ? (
        <div data-rehacer={f.variation_index} className="flex flex-wrap items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5">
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
      ) : null}

      {abierta || enModo ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="variantes">
          {VARIANTES.map((c) => (
            <Variante key={c} fila={f} columna={c} modo={modo} onTocar={onTocar} />
          ))}
        </div>
      ) : null}
    </li>
  );
}

function Variante({
  fila,
  columna,
  modo,
  onTocar,
}: {
  fila: FilaDeRejilla;
  columna: Columna;
  modo?: ModoDeProgresion;
  onTocar: (t: Toque) => void;
}) {
  const d = casillaDe(fila, columna);
  if (!d) {
    // Vacía, pero no muda: dice por qué.
    return (
      <div data-columna={columna} data-vacia className="flex min-h-11 flex-col gap-0.5 rounded-md border border-dashed bg-muted/30 px-2 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">{CABECERA_DE_COLUMNA[columna]}</span>
        <span className="text-xs text-muted-foreground">{fila.porQueVacia[columna] ?? "Sin versión."}</span>
      </div>
    );
  }
  const id = peldanoDe(fila, columna);
  const orden = id != null ? modo?.orden.get(id) : undefined;
  const enAlguna = id != null && (modo?.huella.get(id) ?? 0) > 0;
  return (
    <button
      type="button"
      data-columna={columna}
      onClick={() => onTocar({ fila, columna })}
      className={cn(
        "relative flex min-h-11 w-full flex-col items-start gap-0.5 rounded-md border px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
        orden != null && "ring-2 ring-foreground/70",
      )}
    >
      <span className="flex w-full items-center gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">{CABECERA_DE_COLUMNA[columna]}</span>
        {d.ref ? (
          <span className="font-mono text-[11px] leading-none text-muted-foreground">{d.ref}</span>
        ) : (
          <EtiquetaDePeldano tipo="nuevo" />
        )}
        {orden != null ? (
          <span className="ml-auto rounded-full bg-foreground px-1.5 text-[11px] font-medium tabular-nums text-background">{orden}</span>
        ) : enAlguna ? (
          <span className="ml-auto size-1.5 rounded-full bg-foreground/50" aria-hidden />
        ) : null}
      </span>
      <span className="break-words font-mono text-xs leading-snug">{d.texto}</span>
    </button>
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
      return <TarjetasDelNivel vista={leido.lectura.vista} modo={modo} onTocar={tocar} rehacer={rehacer} />;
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
  return <TarjetasDelNivel vista={lectura.vista} modo={modo} onTocar={tocar} rehacer={rehacer} />;
}
