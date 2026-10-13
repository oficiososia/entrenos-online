"use client";

/**
 * LA BARRA DEL MODO: la cadena que está pinchando, con LOS DOS EJES a la vista.
 *
 * ── POR QUÉ DOS CARRILES Y NO UN NÚMERO POR PASO ────────────────────────────
 * Sus palabras: *«la idea es que entiendan la complejidad de la progresión EN
 * VOLUMEN Y EN TIEMPO, para sacar luego cosas interesantes en los entrenos. Es
 * lo complejo.»* Una progresión que solo enseñe metros se queda corta, y él lo
 * demuestra con sus propios tres peldaños:
 *
 *   750 m  C/45"  →  900 m  C/30"   sube poco y APRIETA el reloj
 *   900 m  C/30"  → 1.800 m  C/1'   DOBLA el volumen y DEVUELVE el reloj
 *
 * Cede en un eje para poder saltar en el otro. Leídos por separado, ninguno de
 * los dos carriles cuenta esa maniobra; juntos, se ve entera.
 *
 * Y la MISMA barra sirve para una progresión de fila —donde el volumen se queda
 * plano y el que se mueve es el reloj el 96,7 % de las veces— sin cambiar de
 * forma: allí el carril de volumen se ve quieto, y **eso es la información**.
 *
 * ── NO HAY MODO ESCONDIDO ───────────────────────────────────────────────────
 * Mientras el modo está activo la barra está fija encima de la rejilla, dice
 * cuántos peldaños lleva y tiene sus tres salidas a la vista: guardar, quitar el
 * último y descartar. `Esc` también descarta, y con algo dentro pregunta una vez
 * — no se tira trabajo sin avisar.
 *
 * ── NI UNA NOTA, NI UNA PUNTUACIÓN, NI UN SEMÁFORO ──────────────────────────
 * El juez es él. La barra enseña lo medido y se calla.
 */

import * as React from "react";
import { GripVertical, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import {
  leerProgresion,
  nombrePorDefecto,
  type EslabonEnConstruccion,
  type PasoDeProgresion,
  type SaltoDeReloj,
  type SaltoDeVolumen,
} from "@/lib/library/progresiones-de-celda";
import { notacionDeVolumen } from "@/lib/workouts/cell-matrix";
import { cn } from "@/lib/utils";

export interface ProgresionBarraProps {
  cadena: readonly EslabonEnConstruccion[];
  /** La unidad de la celda. `null` mientras la rejilla no la ha medido todavía. */
  unidad: "m" | "s" | null;
  /** Reescribiendo una que ya existe: se dice, y el botón cambia de palabra. */
  editando: { id: string; nombre: string } | null;
  /** Cuántos pasos de la que edita se han quedado fuera por no existir ya. */
  huerfanosFuera: number;
  guardando: boolean;
  onGuardar: (nombre: string) => void;
  onQuitarUltimo: () => void;
  onDescartar: () => void;
  onMover: (desde: number, hasta: number) => void;
  /** Quitar un eslabón concreto desde su chip. */
  onQuitar: (workoutId: number) => void;
  /** El nivel que está mirando, para decirle dónde seguir pinchando. */
  nivelALaVista: number;
}

export function ProgresionBarra({
  cadena,
  unidad,
  editando,
  huerfanosFuera,
  guardando,
  onGuardar,
  onQuitarUltimo,
  onDescartar,
  onMover,
  onQuitar,
  nivelALaVista,
}: ProgresionBarraProps) {
  const [confirmando, setConfirmando] = React.useState(false);
  const [nombre, setNombre] = React.useState("");
  const [arrastrando, setArrastrando] = React.useState<number | null>(null);

  const pasos: PasoDeProgresion[] = React.useMemo(
    () =>
      cadena.map((e) => ({
        workoutId: e.workoutId,
        nivel: e.nivel,
        texto: e.texto,
        volumen: e.volumen,
        huerfano: false,
      })),
    [cadena],
  );

  // Mientras la rejilla no ha dicho la unidad no se inventa una: `notacionDeVolumen`
  // en metros escribiría «m» sobre segundos de bici. Los carriles esperan.
  const lectura = React.useMemo(
    () => leerProgresion(pasos, unidad ?? "m"),
    [pasos, unidad],
  );

  /* ── ESC DESCARTA. Con la cadena vacía sale directo; con algo dentro,
        pregunta una vez: no se tira trabajo sin avisar. ─────────────────── */
  const salir = React.useCallback(() => {
    if (cadena.length === 0) {
      onDescartar();
      return;
    }
    if (
      typeof window === "undefined" ||
      window.confirm(
        cadena.length === 1
          ? "¿Descartar la progresión? Tienes 1 peldaño encadenado y se pierde."
          : `¿Descartar la progresión? Tienes ${cadena.length} peldaños encadenados y se pierden.`,
      )
    ) {
      onDescartar();
    }
  }, [cadena.length, onDescartar]);

  React.useEffect(() => {
    function alPulsar(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      // Si hay un diálogo abierto encima, Esc es suyo.
      if (confirmando) return;
      e.preventDefault();
      salir();
    }
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [salir, confirmando]);

  function abrirCartel() {
    setNombre(nombrePorDefecto(pasos));
    setConfirmando(true);
  }

  const nivelesTocados = lectura.niveles;
  const puedeGuardar = cadena.length >= 2 && !guardando;

  return (
    <div
      className="sticky top-0 z-20 rounded-md border border-foreground/25 bg-background/95 px-3 py-2 shadow-sm backdrop-blur"
      role="region"
      aria-label="Nueva progresión"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
          {editando ? `Reescribiendo «${editando.nombre}»` : "Nueva progresión"}
          <span className="ml-2 font-normal normal-case tracking-normal text-muted-foreground">
            {cadena.length === 0
              ? `pincha las celdas en el orden que quieras. Estás en N${nivelALaVista}; puedes cambiar de nivel sin perder la cadena.`
              : cadena.length === 1
                ? "1 peldaño · pincha otro (y puedes cambiar de nivel)"
                : `${cadena.length} peldaños${nivelesTocados.length > 1 ? ` · ${nivelesTocados.map((n) => `N${n}`).join(" → ")}` : ""}`}
          </span>
        </p>
        <button
          type="button"
          onClick={salir}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X className="size-3" aria-hidden />
          Descartar
          <span className="text-muted-foreground/70">· Esc</span>
        </button>
      </div>

      {huerfanosFuera > 0 ? (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-500">
          {huerfanosFuera === 1
            ? "Un peldaño de esta progresión ya no existe y no se ha podido traer a la cadena."
            : `${huerfanosFuera} peldaños de esta progresión ya no existen y no se han podido traer a la cadena.`}{" "}
          Si guardas ahora, se van.
        </p>
      ) : null}

      {cadena.length === 0 ? null : (
        <div className="mt-2 flex items-stretch gap-1 overflow-x-auto pb-1">
          {/* EL RÓTULO DE LOS DOS CARRILES, una sola vez a la izquierda. */}
          {cadena.length > 1 ? (
            <div className="flex shrink-0 flex-col justify-center gap-0.5 pr-1 text-[10px] uppercase leading-tight tracking-wide text-muted-foreground">
              <span>volumen</span>
              <span>reloj</span>
            </div>
          ) : null}

          {cadena.map((e, i) => (
            <React.Fragment key={`${e.workoutId}:${i}`}>
              {i > 0 ? (
                <Conector
                  volumen={lectura.volumen[i - 1]}
                  reloj={lectura.reloj[i - 1]}
                  unidadConocida={unidad !== null}
                />
              ) : null}
              <Chip
                orden={i + 1}
                eslabon={e}
                reloj={lectura.relojes[i] ?? null}
                unidad={unidad}
                arrastrando={arrastrando === i}
                primero={i === 0}
                ultimo={i === cadena.length - 1}
                onArrastrar={() => setArrastrando(i)}
                onSoltarEncima={() => {
                  if (arrastrando !== null && arrastrando !== i) onMover(arrastrando, i);
                  setArrastrando(null);
                }}
                onFinArrastre={() => setArrastrando(null)}
                onMoverIzquierda={() => onMover(i, i - 1)}
                onMoverDerecha={() => onMover(i, i + 1)}
                onQuitar={() => onQuitar(e.workoutId)}
              />
            </React.Fragment>
          ))}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={abrirCartel} disabled={!puedeGuardar}>
          {guardando ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {editando ? "Guardar los cambios" : "Guardar la progresión"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onQuitarUltimo}
          disabled={cadena.length === 0 || guardando}
        >
          Quitar el último
        </Button>
        {cadena.length === 1 ? (
          <span className="text-xs text-muted-foreground">
            Una progresión son al menos dos peldaños encadenados.
          </span>
        ) : null}
      </div>

      {/* ── ANTES DE ESCRIBIR EN LA BASE: qué pasa, sobre qué, y si se deshace ──
          Copiado del tono del cartel de `/library/reparto`. La diferencia con
          aquél se dice en voz alta: esto NO cambia ningún entreno. */}
      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {editando
                ? `Reescribir «${editando.nombre}» · ${cadena.length} peldaños`
                : `Guardar la progresión · ${cadena.length} peldaños`}
            </AlertDialogTitle>
            {/* QUÉ VA A PASAR, SOBRE CUÁNTAS COSAS Y SI SE PUEDE DESHACER —
                copiado del tono del cartel de `/library/reparto`. La diferencia
                con aquél se dice en voz alta: esto no escribe encima de nada. */}
            <AlertDialogDescription>
              {nivelesTocados.length > 1
                ? `Cruza ${nivelesTocados.length} niveles (${nivelesTocados.map((n) => `N${n}`).join(", ")}).`
                : `Se queda dentro de N${nivelesTocados[0] ?? nivelALaVista}.`}{" "}
              <strong className="font-medium text-foreground">No cambia ningún entreno</strong>
              : solo guarda el orden en que los encadenas. Puedes editarla o borrarla después
              desde el selector.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-1">
            <label
              htmlFor="nombre-progresion"
              className="text-xs font-medium text-foreground"
            >
              Cómo la llamas
            </label>
            <Input
              id="nombre-progresion"
              value={nombre}
              onChange={(ev) => setNombre(ev.target.value)}
              maxLength={120}
              autoFocus
              placeholder="Volumen largo"
            />
            <p className="text-xs text-muted-foreground">
              Es lo que vas a leer en el selector, encima de la rejilla.
            </p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={guardando || nombre.trim().length === 0}
              onClick={(ev) => {
                ev.preventDefault();
                onGuardar(nombre.trim());
                setConfirmando(false);
              }}
            >
              {guardando ? "Guardando…" : "Sí, guardarla"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Un paso                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * EL CHIP LLEVA SU NIVEL ESCRITO. Es lo que hace legible una cadena que cruza
 * niveles: sin el `N1` / `N5` / `N10` delante, tres cifras de volumen sueltas no
 * dicen de dónde salen.
 *
 * Y el número va DENTRO DE UN CÍRCULO, nunca con la palabra «peldaño». En la
 * misma rejilla conviven dos numeraciones que se llaman igual —el
 * `variation_index` que la casilla ya rotula, y el paso de la progresión— y
 * escribir la palabra las confundiría. Está preguntado (§8.5 del diseño).
 */
function Chip({
  orden,
  eslabon,
  reloj,
  unidad,
  arrastrando,
  primero,
  ultimo,
  onArrastrar,
  onSoltarEncima,
  onFinArrastre,
  onMoverIzquierda,
  onMoverDerecha,
  onQuitar,
}: {
  orden: number;
  eslabon: EslabonEnConstruccion;
  reloj: string | null;
  unidad: "m" | "s" | null;
  arrastrando: boolean;
  primero: boolean;
  ultimo: boolean;
  onArrastrar: () => void;
  onSoltarEncima: () => void;
  onFinArrastre: () => void;
  onMoverIzquierda: () => void;
  onMoverDerecha: () => void;
  onQuitar: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={onArrastrar}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onSoltarEncima();
      }}
      onDragEnd={onFinArrastre}
      className={cn(
        "flex shrink-0 cursor-grab items-start gap-1.5 rounded-md border bg-muted/40 px-2 py-1.5",
        arrastrando && "opacity-50",
      )}
      title={eslabon.texto}
    >
      <GripVertical className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
      <AroDeOrden orden={orden} />
      <div className="min-w-0">
        <p className="whitespace-nowrap text-xs font-medium tabular-nums text-foreground">
          N{eslabon.nivel}
          {eslabon.volumen !== null && unidad !== null ? (
            <>
              {" · "}
              {notacionDeVolumen(eslabon.volumen, unidad)}
            </>
          ) : (
            <span className="font-normal text-muted-foreground"> · sin medir</span>
          )}
          {reloj ? (
            <span className="ml-1.5 font-mono font-normal text-muted-foreground">{reloj}</span>
          ) : null}
        </p>
        <p className="max-w-[16rem] truncate font-mono text-[11px] leading-snug text-muted-foreground">
          {eslabon.texto}
        </p>
        <div className="mt-0.5 flex items-center gap-0.5">
          <BotonMinusculo
            etiqueta="Mover a la izquierda"
            deshabilitado={primero}
            onClick={onMoverIzquierda}
          >
            ‹
          </BotonMinusculo>
          <BotonMinusculo
            etiqueta="Mover a la derecha"
            deshabilitado={ultimo}
            onClick={onMoverDerecha}
          >
            ›
          </BotonMinusculo>
          <BotonMinusculo etiqueta="Quitar de la cadena" onClick={onQuitar}>
            ×
          </BotonMinusculo>
        </div>
      </div>
    </div>
  );
}

function BotonMinusculo({
  children,
  etiqueta,
  deshabilitado,
  onClick,
}: {
  children: React.ReactNode;
  etiqueta: string;
  deshabilitado?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitado}
      aria-label={etiqueta}
      title={etiqueta}
      className="rounded px-1 text-xs leading-none text-muted-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-30"
    >
      {children}
    </button>
  );
}

/**
 * EL NÚMERO ES EL DATO; EL ARO SOLO LO AGRUPA. Se usa la misma marca aquí y en
 * la casilla de la rejilla para que el ① de la barra y el ① de la rejilla se
 * lean como la misma cosa.
 */
export function AroDeOrden({
  orden,
  className,
}: {
  orden: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-foreground/70 text-[10px] font-semibold leading-none tabular-nums text-foreground",
        className,
      )}
      aria-hidden
    >
      {orden}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Los dos carriles, entre dos pasos                                           */
/* -------------------------------------------------------------------------- */

function Conector({
  volumen,
  reloj,
  unidadConocida,
}: {
  volumen: SaltoDeVolumen | undefined;
  reloj: SaltoDeReloj | undefined;
  unidadConocida: boolean;
}) {
  return (
    <div className="flex shrink-0 flex-col justify-center gap-0.5 px-1.5 text-center">
      <span
        className={cn(
          "whitespace-nowrap text-[11px] leading-tight tabular-nums",
          volumen?.clase === "sube"
            ? "font-medium text-foreground"
            : volumen?.clase === "baja"
              ? "font-medium text-foreground"
              : "text-muted-foreground",
        )}
      >
        {/* Sin la unidad medida no se escribe una: un `+150 m` sobre segundos de
            bici sería un dato falso con cara de dato. */}
        {!unidadConocida ? "—" : (volumen?.texto ?? "—")}
      </span>
      <span
        className={cn(
          "whitespace-nowrap text-[11px] leading-tight",
          reloj?.clase === "aprieta" || reloj?.clase === "devuelve"
            ? "font-medium text-foreground"
            : "text-muted-foreground",
        )}
        title={
          reloj?.clase === "cambia"
            ? "El reloj cambia, pero las marcas no están en tiempo (o hay varias): no se dice hacia dónde va."
            : undefined
        }
      >
        {reloj?.texto ?? "—"}
      </span>
    </div>
  );
}
