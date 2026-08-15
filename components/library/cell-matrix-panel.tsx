"use client";

/**
 * LA MATRIZ DE UNA CELDA, EN PANTALLA. Solo VER.
 *
 * Filas hacia el esfuerzo más CONTINUO a volumen fijo; columnas subiendo la
 * DOSIS. Es la doctrina de la celda-matriz puesta donde él puede mirarla, que
 * hasta hoy solo existía en `scripts/eval/`.
 *
 * ── Lo que este panel NO hace, a propósito ──────────────────────────────────
 * No guarda. No premarca nada. No propone texto de entreno (eso lo pone el
 * generador, y es otra fase). Enseña el ESQUELETO: qué formas caben, con cuánto
 * volumen, dónde hay hueco y cuánto se desvía cada casilla de la dosis de su
 * columna.
 *
 * El contrato visual está copiado de `import-tp-grid.tsx`, que es la única
 * rejilla 2D que ya funcionaba en esta app: casillas en estados distintos, los
 * huecos EN BLANCO con su motivo, y nada aprobado por defecto. Se copia el
 * contrato, no el componente — sus ejes son otros (nivel × peldaño).
 */

import * as React from "react";
import { AlertTriangle, Loader2, Target } from "lucide-react";

import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import type { MatrizDeCeldaVista } from "@/app/(app)/library/cell-matrix-actions";
import type { MatrizCeldaOk } from "@/lib/library/matriz-celda";
import { cn } from "@/lib/utils";

/** `0.028` → `"2,8"`. En castellano la coma decimal no es opcional. */
function pct(x: number, decimales = 1): string {
  return (x * 100).toFixed(decimales).replace(".", ",");
}

/**
 * El estado lleva SIEMPRE el `para` del entreno al que pertenece. Así, cuando
 * cambia `workoutId`, la pantalla vuelve a «cargando» sin un `setState`
 * síncrono dentro del efecto (que dispara renders en cascada): lo que había es
 * de otro entreno y se descarta al renderizar, no al montar.
 */
type EstadoPanel =
  | { fase: "cargando"; para: number }
  | { fase: "error"; para: number; mensaje: string }
  | { fase: "listo"; para: number; vista: MatrizDeCeldaVista };

export function CellMatrixPanel({ workoutId }: { workoutId: number }) {
  const [estado, setEstado] = React.useState<EstadoPanel>({ fase: "cargando", para: workoutId });

  React.useEffect(() => {
    let vivo = true;
    proponerMatrizCelda({ workout_id: workoutId })
      .then((res) => {
        if (!vivo) return;
        setEstado(
          res.ok
            ? { fase: "listo", para: workoutId, vista: res.data }
            : { fase: "error", para: workoutId, mensaje: res.error },
        );
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        // «La consulta falló» NUNCA se sirve como «no hay datos».
        console.error("[CellMatrixPanel] fallo pidiendo la matriz:", err);
        setEstado({
          fase: "error",
          para: workoutId,
          mensaje: "No se pudo calcular la matriz de esta celda.",
        });
      });
    return () => {
      vivo = false;
    };
  }, [workoutId]);

  if (estado.fase === "cargando" || estado.para !== workoutId) {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-4 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Midiendo la celda…
      </div>
    );
  }

  if (estado.fase === "error") {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>{estado.mensaje}</span>
      </div>
    );
  }

  const { matriz, coordenada, peldanos } = estado.vista;

  if (!matriz.medible) {
    return (
      <div className="rounded-md border bg-muted/20 px-3 py-2.5">
        <p className="text-sm font-medium text-foreground">
          Esta celda no se puede poner en matriz todavía
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{matriz.motivo}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border bg-muted/20 p-3">
      <Semilla matriz={matriz} nivel={coordenada.nivel} peldanos={peldanos} />
      <Parametros matriz={matriz} />
      <Rejilla matriz={matriz} zona={coordenada.zona} />
      <Avisos avisos={matriz.avisos} />
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Solo lectura: esta vista no escribe nada en el catálogo. Las filas van hacia el esfuerzo más
        continuo a volumen fijo; las columnas suben la dosis. El número de filas lo dicta la
        geometría, no la convención de 10.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* De qué entreno se ha partido, y si cabe en su propia matriz                 */
/* -------------------------------------------------------------------------- */

function Semilla({
  matriz,
  nivel,
  peldanos,
}: {
  matriz: MatrizCeldaOk;
  nivel: number;
  peldanos: number;
}) {
  const s = matriz.semilla;
  const cabe = matriz.semillaEnLaMatriz;

  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">
        Partiendo de este entreno suyo · N{nivel} · {peldanos} peldaños en la celda
      </p>
      <code className="block break-words font-mono text-xs leading-snug text-foreground">
        {s.texto}
      </code>
      <p className="text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          {s.volumen} {s.unidad}
        </span>{" "}
        en zona · {s.piezas} trozos · continuidad{" "}
        <span className="tabular-nums">{s.continuidad.toFixed(3).replace(".", ",")}</span>
        {s.volumenSegunComposicion !== undefined ? (
          <>
            {" "}
            · <span className="text-amber-700 dark:text-amber-500">
              la composición lee {s.volumenSegunComposicion} {s.unidad}
            </span>
          </>
        ) : null}
      </p>
      {/* LA COMPROBACIÓN QUE NADIE HACÍA: ¿cabe su entreno en la rejilla
          construida para él? Las dos ramas se ven; no es un cartel decorativo. */}
      <p
        className={cn(
          "inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px]",
          cabe
            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : "bg-amber-500/10 text-amber-700 dark:text-amber-500",
        )}
      >
        <Target className="size-3" aria-hidden />
        {cabe
          ? `Su entreno es la casilla fila ${cabe.fila} · columna ${cabe.col}`
          : "La rejilla no contiene su propio entreno"}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Los parámetros — cada uno con de dónde sale                                 */
/* -------------------------------------------------------------------------- */

function Parametros({ matriz }: { matriz: MatrizCeldaOk }) {
  const p = matriz.parametros;
  const items: Array<{ etiqueta: string; valor: string; procedencia: string }> = [
    { etiqueta: "grano", valor: String(p.quantum.valor), procedencia: p.quantum.procedencia },
    { etiqueta: "pieza mín.", valor: String(p.minPiece.valor), procedencia: p.minPiece.procedencia },
    { etiqueta: "pieza máx.", valor: String(p.maxPiece.valor), procedencia: p.maxPiece.procedencia },
    { etiqueta: "repes máx.", valor: `<${p.maxReps.valor + 1}`, procedencia: p.maxReps.procedencia },
    { etiqueta: "escalón", valor: `+${pct(p.escalon.valor)}%`, procedencia: p.escalon.procedencia },
  ];

  return (
    <div>
      <p className="mb-1 text-[11px] text-muted-foreground">
        Parámetros — medidos de sus entrenos en esta celda, no elegidos aquí (pasa el ratón para ver
        de dónde sale cada uno)
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <li
            key={i.etiqueta}
            title={i.procedencia}
            className="cursor-help rounded border bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground"
          >
            {i.etiqueta}{" "}
            <span className="font-medium tabular-nums text-foreground">{i.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* La rejilla                                                                  */
/* -------------------------------------------------------------------------- */

function Rejilla({ matriz, zona }: { matriz: MatrizCeldaOk; zona: string }) {
  const { esqueleto, pasos, semillaEnLaMatriz } = matriz;
  const unidad = matriz.semilla.unidad;
  const fueraDeVocabulario = new Set(
    matriz.casillasFueraDeVocabulario.map((c) => `${c.fila}:${c.col}`),
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">
          Matriz de la celda: filas por continuidad, columnas por volumen. Solo lectura.
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="w-20 text-left align-bottom text-[11px] font-normal text-muted-foreground"
            >
              continuidad
            </th>
            {pasos.map((paso, j) => (
              <th
                key={j}
                scope="col"
                className="text-left align-bottom text-[11px] font-normal text-muted-foreground"
              >
                <span className="block font-medium tabular-nums text-foreground">
                  {paso.volume} {unidad}
                </span>
                {paso.nominal === 0 ? (
                  <span className="block">base</span>
                ) : (
                  <span className="block tabular-nums">
                    +{pct(paso.real)}% {Math.abs(paso.real - paso.nominal) > 1e-9 ? `(pedía +${pct(paso.nominal)}%)` : null}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {esqueleto.rows.map((row, i) => (
            <tr key={i}>
              <th
                scope="row"
                className="text-left align-top text-[11px] font-medium tabular-nums text-muted-foreground"
              >
                ≈{row.targetContinuity.toFixed(2).replace(".", ",")}
              </th>
              {row.cells.map((cell, j) => (
                <td key={j} className="align-top">
                  <Casilla
                    cell={cell}
                    zona={zona}
                    unidad={unidad}
                    volumenColumna={esqueleto.volumes[j] ?? 0}
                    continuidadFila={row.targetContinuity}
                    esLaSuya={
                      semillaEnLaMatriz !== null &&
                      semillaEnLaMatriz.fila === i + 1 &&
                      semillaEnLaMatriz.col === j + 1
                    }
                    fueraDeVocabulario={fueraDeVocabulario.has(`${i + 1}:${j + 1}`)}
                    vocabulario={matriz.vocabulario}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Casilla({
  cell,
  zona,
  unidad,
  volumenColumna,
  continuidadFila,
  esLaSuya,
  fueraDeVocabulario,
  vocabulario,
}: {
  cell: { reps: number; piece: number; volume: number; volumeDeviation: number } | null;
  zona: string;
  unidad: "m" | "s";
  volumenColumna: number;
  continuidadFila: number;
  esLaSuya: boolean;
  /** Su pieza no está entre las que él escribe en esta celda. */
  fueraDeVocabulario: boolean;
  vocabulario: number[];
}) {
  if (cell === null) {
    // HUECO: en blanco y con el motivo, nunca rellenado con la casilla de al
    // lado. Rellenar es lo que producía `2x775` cuatro veces seguidas.
    return (
      <div
        className="flex min-h-14 flex-col justify-center rounded-md border border-dashed px-2 py-1.5"
        title={`Continuidad ≈${continuidadFila.toFixed(2)} no cabe en ${volumenColumna} ${unidad} con estos parámetros.`}
      >
        <span className="text-[11px] italic leading-snug text-muted-foreground">no cabe</span>
      </div>
    );
  }

  const desvio = cell.volumeDeviation;
  const exacto = desvio <= 1e-9;

  return (
    <div
      className={cn(
        "flex min-h-14 flex-col gap-0.5 rounded-md border px-2 py-1.5",
        esLaSuya ? "border-emerald-500/50 bg-emerald-500/5" : "bg-background",
      )}
    >
      <code className="font-mono text-[11px] font-medium leading-snug text-foreground">
        {cell.reps}x{cell.piece}
        {zona}
      </code>
      {/* LA DESVIACIÓN DE VOLUMEN, SIEMPRE. La banda de ±3% es lo que hace que
          la matriz tenga filas recorribles; ocultarla sería mentir sobre la
          invariante de la columna. */}
      {exacto ? (
        <span className="text-[10px] leading-snug text-muted-foreground tabular-nums">
          {cell.volume} {unidad} · exacto
        </span>
      ) : (
        <span className="text-[10px] leading-snug text-amber-700 tabular-nums dark:text-amber-500">
          {cell.volume} {unidad} · {cell.volume > volumenColumna ? "+" : "−"}
          {pct(desvio)}% de {volumenColumna}
        </span>
      )}
      {esLaSuya ? (
        <span className="text-[10px] leading-snug text-emerald-700 dark:text-emerald-400">
          es su entreno
        </span>
      ) : null}
      {/* VARIACIÓN, NO FALLO. Se informa y no se rechaza: es su doctrina, y ya
          se intentó lo contrario una vez. */}
      {fueraDeVocabulario ? (
        <span
          className="text-[10px] leading-snug text-muted-foreground"
          title={`Aquí él escribe ${vocabulario.join(", ")} ${unidad}. La pieza de ${cell.piece} es una variación de la rejilla, no un fallo.`}
        >
          ✎ pieza que no escribe aquí
        </span>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos                                                                      */
/* -------------------------------------------------------------------------- */

function Avisos({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null;
  return (
    <details className="rounded border bg-background px-2 py-1.5">
      <summary className="cursor-pointer text-[11px] font-medium text-muted-foreground">
        {avisos.length} {avisos.length === 1 ? "aviso" : "avisos"} del esqueleto
      </summary>
      <ul className="mt-1.5 space-y-1">
        {avisos.map((a) => (
          <li key={a} className="flex gap-1.5 text-[10px] leading-snug text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-2.5 shrink-0" aria-hidden />
            <span>{a}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
