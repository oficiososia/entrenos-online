"use client";

/**
 * EL SELECTOR: qué progresión está encendida sobre la rejilla, y una sola a la
 * vez.
 *
 * ── POR QUÉ UNA SOLA ────────────────────────────────────────────────────────
 * Una celda puede estar en VARIAS progresiones. Si el sombreado significara
 * «usada», con tres o cuatro la rejilla acabaría sombreada entera y dejaría de
 * decir nada. Con el selector, **«Ninguna» es el estado por defecto** y con él
 * la rejilla se ve exactamente como hoy: nada cambia si no pides nada.
 *
 * ── LOS DOS EJES TAMBIÉN AL MIRAR, NO SOLO AL CONSTRUIR ─────────────────────
 * Al encender una progresión se despliegan sus mismos dos carriles —volumen y
 * reloj—, porque mirar una progresión sin ver los dos ejes moviéndose es
 * quedarse corto: *«la complejidad de la progresión en volumen y en tiempo… es
 * lo complejo»*.
 *
 * ── LA TABLA PUEDE NO EXISTIR, Y ESO NO ES «NO HAY NINGUNA» ─────────────────
 * La migración está escrita y **no aplicada** a propósito. Mientras lo esté, el
 * selector lo dice con esas palabras y con el nombre del fichero: servir «no
 * hay progresiones» sería el defecto que esta casa ya pagó doce veces.
 */

import * as React from "react";
import { AlertTriangle, Loader2, Pencil, Plus, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { notacionDeVolumen } from "@/lib/workouts/cell-matrix";
import { leerProgresion, type PasoDeProgresion } from "@/lib/library/progresiones-de-celda";
import type { ProgresionDeCelda } from "@/app/(app)/library/progresiones-actions";
import type { EstadoDeLectura } from "@/components/library/use-progresiones-de-celda";
import { AroDeOrden } from "@/components/library/progresion-barra";

export interface ProgresionSelectorProps {
  lectura: EstadoDeLectura;
  encendidaId: string | null;
  encendida: ProgresionDeCelda | null;
  /** La unidad de la celda, medida por la rejilla. `null` = todavía no se sabe. */
  unidad: "m" | "s" | null;
  /** Hay un modo activo: el selector se aparta y no compite con la barra. */
  enModo: boolean;
  ocupado: boolean;
  onElegir: (id: string | null) => void;
  onNueva: () => void;
  onEditar: (p: ProgresionDeCelda) => void;
  onBorrar: (p: ProgresionDeCelda) => void;
}

export function ProgresionSelector({
  lectura,
  encendidaId,
  encendida,
  unidad,
  enModo,
  ocupado,
  onElegir,
  onNueva,
  onEditar,
  onBorrar,
}: ProgresionSelectorProps) {
  if (enModo) return null;

  if (lectura.fase === "cargando") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        Leyendo las progresiones guardadas…
      </p>
    );
  }

  /* ── UN ERROR SE VE COMO ERROR ─────────────────────────────────────────── */
  if (lectura.fase === "error") {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          {lectura.mensaje} <strong className="font-medium">No es que no haya ninguna</strong>:
          es que la consulta ha fallado.
        </span>
      </div>
    );
  }

  /* ── LA MIGRACIÓN NO ESTÁ APLICADA, Y ES UNA DECISIÓN SUYA ─────────────── */
  if (lectura.fase === "sin_tabla") {
    return (
      <div className="rounded-md border border-dashed px-2.5 py-2">
        <p className="text-xs font-medium text-foreground">
          Las progresiones todavía no se pueden guardar.
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          La tabla no existe en la base porque su migración está escrita pero{" "}
          <strong className="font-medium text-foreground">sin aplicar</strong>, y aplicarla
          es una decisión tuya:{" "}
          <code className="font-mono text-[11px]">{lectura.migracion}</code>. Puedes probar el
          modo ahora mismo —pinchar celdas, verlas encadenadas y leer los dos ejes—; lo único
          que no funciona todavía es el botón de guardar.
        </p>
        <button
          type="button"
          onClick={onNueva}
          className="mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-foreground underline-offset-2 transition-colors hover:bg-muted hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="size-3" aria-hidden />
          Nueva progresión
        </button>
      </div>
    );
  }

  const { progresiones } = lectura;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* NI «celda» NI «bloque»: las dos palabras están cruzadas entre su
            vocabulario y el del código, y una tercera —«progresión»— ya está
            cogida dos veces más en la app. Hasta que él diga cómo las llama, el
            rótulo no usa ninguna de las tres para nombrar el contenedor. */}
        <span className="text-xs text-muted-foreground">Progresiones guardadas</span>

        <Pastilla
          activa={encendidaId === null}
          onClick={() => onElegir(null)}
          titulo="Sin ninguna encendida, la rejilla se ve como siempre"
        >
          Ninguna
        </Pastilla>

        {progresiones.map((p) => (
          <Pastilla
            key={p.id}
            activa={encendidaId === p.id}
            onClick={() => onElegir(encendidaId === p.id ? null : p.id)}
            titulo={`${p.pasos.length} peldaños`}
          >
            {p.nombre}
            <span className="ml-1 tabular-nums text-muted-foreground">· {p.pasos.length}</span>
          </Pastilla>
        ))}

        <button
          type="button"
          onClick={onNueva}
          className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="size-3" aria-hidden />
          Nueva progresión
        </button>
      </div>

      {encendida ? (
        <ProgresionEncendida
          progresion={encendida}
          unidad={unidad}
          ocupado={ocupado}
          onEditar={() => onEditar(encendida)}
          onBorrar={() => onBorrar(encendida)}
        />
      ) : null}
    </div>
  );
}

function Pastilla({
  children,
  activa,
  titulo,
  onClick,
}: {
  children: React.ReactNode;
  activa: boolean;
  titulo?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      title={titulo}
      className={cn(
        "rounded-full border px-2 py-0.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        activa
          ? "border-foreground/60 bg-foreground text-background"
          : "border-border text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* La encendida, con sus dos carriles                                          */
/* -------------------------------------------------------------------------- */

function ProgresionEncendida({
  progresion,
  unidad,
  ocupado,
  onEditar,
  onBorrar,
}: {
  progresion: ProgresionDeCelda;
  unidad: "m" | "s" | null;
  ocupado: boolean;
  onEditar: () => void;
  onBorrar: () => void;
}) {
  const lectura = React.useMemo(
    () => leerProgresion(progresion.pasos, unidad ?? "m"),
    [progresion.pasos, unidad],
  );
  const huerfanos = progresion.pasos.filter((p) => p.huerfano).length;

  return (
    <div className="rounded-md border bg-muted/20 px-2.5 py-2">
      <div className="flex items-stretch gap-1 overflow-x-auto pb-1">
        {progresion.pasos.length > 1 ? (
          <div className="flex shrink-0 flex-col justify-center gap-0.5 pr-1 text-[10px] uppercase leading-tight tracking-wide text-muted-foreground">
            <span>volumen</span>
            <span>reloj</span>
          </div>
        ) : null}

        {progresion.pasos.map((paso, i) => (
          <React.Fragment key={i}>
            {i > 0 ? (
              <div className="flex shrink-0 flex-col justify-center gap-0.5 px-1.5 text-center">
                <span
                  className={cn(
                    "whitespace-nowrap text-[11px] leading-tight tabular-nums",
                    lectura.volumen[i - 1]?.clase === "sin_medida" || unidad === null
                      ? "text-muted-foreground"
                      : "font-medium text-foreground",
                  )}
                >
                  {unidad === null ? "—" : (lectura.volumen[i - 1]?.texto ?? "—")}
                </span>
                <span
                  className={cn(
                    "whitespace-nowrap text-[11px] leading-tight",
                    lectura.reloj[i - 1]?.clase === "aprieta" ||
                      lectura.reloj[i - 1]?.clase === "devuelve"
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {lectura.reloj[i - 1]?.texto ?? "—"}
                </span>
              </div>
            ) : null}
            <PasoLeido
              orden={i + 1}
              paso={paso}
              reloj={lectura.relojes[i] ?? null}
              unidad={unidad}
            />
          </React.Fragment>
        ))}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onEditar}
          disabled={ocupado}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
        >
          <Pencil className="size-3" aria-hidden />
          Editar el orden
        </button>
        <button
          type="button"
          onClick={onBorrar}
          disabled={ocupado}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
          title="Se borra la progresión, no los entrenos"
        >
          <Trash2 className="size-3" aria-hidden />
          Borrar
        </button>
        {huerfanos > 0 ? (
          <span className="text-xs text-amber-700 dark:text-amber-500">
            {huerfanos === 1
              ? "1 peldaño de esta progresión ya no existe."
              : `${huerfanos} peldaños de esta progresión ya no existen.`}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * UN PELDAÑO QUE YA NO EXISTE NO ENCOGE LA PROGRESIÓN: se queda, se dice, y se
 * enseña la notación que tenía el día que él lo encadenó. Un error se ve como
 * error.
 */
function PasoLeido({
  orden,
  paso,
  reloj,
  unidad,
}: {
  orden: number;
  paso: PasoDeProgresion;
  reloj: string | null;
  unidad: "m" | "s" | null;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-start gap-1.5 rounded-md border px-2 py-1.5",
        paso.huerfano
          ? "border-dashed border-amber-600/50 bg-amber-500/5"
          : "border-border bg-background",
      )}
      title={paso.texto}
    >
      <AroDeOrden orden={orden} />
      <div className="min-w-0">
        <p className="whitespace-nowrap text-xs font-medium tabular-nums text-foreground">
          {paso.nivel !== null ? `N${paso.nivel}` : "N?"}
          {paso.volumen !== null && unidad !== null ? (
            <>
              {" · "}
              {notacionDeVolumen(paso.volumen, unidad)}
            </>
          ) : null}
          {reloj ? (
            <span className="ml-1.5 font-mono font-normal text-muted-foreground">{reloj}</span>
          ) : null}
        </p>
        <p className="max-w-[16rem] truncate font-mono text-[11px] leading-snug text-muted-foreground">
          {paso.texto || "—"}
        </p>
        {paso.huerfano ? (
          <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-500">
            este peldaño ya no existe
          </p>
        ) : null}
      </div>
    </div>
  );
}
