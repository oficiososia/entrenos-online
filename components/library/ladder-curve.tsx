/**
 * CURVA DE LA ESCALERA — la dureza de los peldaños de UNA celda, dibujada.
 *
 * Los textos del editor dicen QUÉ hay en cada peldaño; esta gráfica dice si de
 * verdad SUBEN. De un vistazo se ve lo que el texto esconde: si la escalera
 * progresa o es plana, dónde está el salto, y qué peldaño se sale de la línea.
 *
 * SVG inline, sin librería de gráficos (ver el informe de la tarea): el
 * proyecto no tiene ninguna en `package.json` y ya resuelve así sus otras
 * gráficas (components/strava/*, components/usage/*). Para una curva de 10
 * puntos, meter recharts (~90 kB) sería pagar un peaje por nada.
 *
 * La aritmética (normalizado, recta ideal, salto, desviación, huecos) NO vive
 * aquí sino en `lib/library/ladder-health.ts`, que se prueba sin DOM.
 */
import * as React from "react";

import { cn } from "@/lib/utils";
import {
  buildLadderCurve,
  formatSpan,
  type LadderCurvePoint,
  type LadderRungMetrics,
} from "@/lib/library/ladder-health";

/* Geometría del lienzo. viewBox fijo + `w-full`: escala con el popover. */
const W = 300;
const H = 108;
const PAD_L = 20;
const PAD_R = 8;
const PAD_T = 8;
const PAD_B = 16;
const INNER_W = W - PAD_L - PAD_R;
const INNER_H = H - PAD_T - PAD_B;

/** Normalizado [0,1] → píxel del viewBox (Y invertido: 0 abajo). */
const px = (x: number) => PAD_L + x * INNER_W;
const py = (y: number) => PAD_T + INNER_H - y * INNER_H;

/** Líneas guía del eje Y. Solo 0 / .5 / 1 llevan etiqueta: el resto es ruido. */
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1] as const;
const Y_LABELLED = new Set([0, 0.5, 1]);

function polylinePoints(seg: readonly LadderCurvePoint[]): string {
  return seg.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(" ");
}

export function LadderCurve({
  rungs,
  className,
}: {
  /** Los peldaños de la celda, en orden. Puede venir vacío. */
  rungs: readonly LadderRungMetrics[];
  className?: string;
}) {
  // Una celda tiene hasta 10 peldaños y el popover re-renderiza en cada tecla
  // del textarea: sin memo, la curva se recalcularía en cada pulsación.
  const curve = React.useMemo(() => buildLadderCurve(rungs), [rungs]);

  if (curve.points.length === 0) {
    return (
      <p
        data-testid="ladder-curve-empty"
        className="rounded-md border border-dashed px-2 py-3 text-center text-[11px] text-muted-foreground"
      >
        Celda vacía — no hay peldaños que dibujar.
      </p>
    );
  }

  if (curve.measuredCount === 0) {
    return (
      <p
        data-testid="ladder-curve-unmeasured"
        className="rounded-md border border-dashed px-2 py-3 text-center text-[11px] text-muted-foreground"
      >
        {curve.points.length === 1 ? "El peldaño" : "Ninguno de los peldaños"} tiene
        dureza medida — la estructura no permite medirla.
      </p>
    );
  }

  const unmeasured = curve.points.filter((p) => !p.measured).map((p) => p.idx);
  const jumpPair =
    curve.biggestJump &&
    curve.points.filter(
      (p) => p.idx === curve.biggestJump!.fromIdx || p.idx === curve.biggestJump!.toIdx,
    );

  const summary =
    curve.span === null
      ? "un solo peldaño medido, no hay recorrido"
      : `recorrido de dureza ${formatSpan(curve.span)} entre el primer y el último peldaño medidos`;

  return (
    <figure className={cn("flex flex-col gap-1", className)}>
      <svg
        data-testid="ladder-curve"
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`Curva de dureza de los peldaños — ${summary}`}
      >
        <title>{`Curva de dureza — ${summary}`}</title>

        {/* Rejilla y eje Y (dureza 0..1, escala ABSOLUTA, nunca autoescalada). */}
        {Y_TICKS.map((t) => (
          <g key={t}>
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={py(t)}
              y2={py(t)}
              className="stroke-border"
              strokeWidth={t === 0 ? 1 : 0.5}
              strokeDasharray={t === 0 ? undefined : "2 3"}
            />
            {Y_LABELLED.has(t) && (
              <text
                x={PAD_L - 4}
                y={py(t) + 3}
                textAnchor="end"
                className="fill-muted-foreground text-[7px] tabular-nums"
              >
                {t === 0 ? "0" : t === 1 ? "1" : ".5"}
              </text>
            )}
          </g>
        ))}

        {/* Recta ideal primero→último: la referencia contra la que se ve quién
            se sale. Punteada y apagada — es guía, no dato. */}
        {curve.trend && (
          <line
            x1={px(curve.trend.x1)}
            y1={py(curve.trend.y1)}
            x2={px(curve.trend.x2)}
            y2={py(curve.trend.y2)}
            className="stroke-muted-foreground/70"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}

        {/* La escalera. Un `polyline` por tramo contiguo: los peldaños sin
            medir dejan HUECO en vez de una línea que se inventa el dato. */}
        {curve.segments.map((seg, i) =>
          seg.length >= 2 ? (
            <polyline
              key={`seg-${i}`}
              points={polylinePoints(seg)}
              fill="none"
              className="stroke-primary"
              strokeWidth={1.75}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null,
        )}

        {/* EL salto — el tramo más grande, engrosado para que salte a la vista. */}
        {jumpPair && jumpPair.length === 2 && (
          <line
            x1={px(jumpPair[0]!.x)}
            y1={py(jumpPair[0]!.y)}
            x2={px(jumpPair[1]!.x)}
            y2={py(jumpPair[1]!.y)}
            className="stroke-primary"
            strokeWidth={3.5}
            strokeLinecap="round"
            data-testid="ladder-curve-jump"
          />
        )}

        {/* Peldaños. La FORMA distingue los casos, no solo el color:
            · círculo relleno   → medido, densidad fiable
            · rombo hueco       → medido, densidad NO fiable (solo continuidad)
            · aspa en el suelo  → sin medir */}
        {curve.points.map((p) => {
          const cx = px(p.x);
          if (!p.measured) {
            const y = py(0);
            return (
              <g key={p.idx} data-testid={`rung-unmeasured-${p.idx}`}>
                <line
                  x1={cx - 2.5}
                  y1={y - 2.5}
                  x2={cx + 2.5}
                  y2={y + 2.5}
                  className="stroke-muted-foreground"
                  strokeWidth={1}
                />
                <line
                  x1={cx - 2.5}
                  y1={y + 2.5}
                  x2={cx + 2.5}
                  y2={y - 2.5}
                  className="stroke-muted-foreground"
                  strokeWidth={1}
                />
              </g>
            );
          }
          const cy = py(p.y);
          const isOutlier = curve.outlier?.idx === p.idx;
          return (
            <g key={p.idx}>
              {isOutlier && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={5.5}
                  fill="none"
                  className="stroke-foreground"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                  data-testid={`rung-outlier-${p.idx}`}
                />
              )}
              {p.densityReliable ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={2.6}
                  className="fill-primary stroke-background"
                  strokeWidth={1}
                  data-testid={`rung-${p.idx}`}
                />
              ) : (
                <rect
                  x={cx - 2.6}
                  y={cy - 2.6}
                  width={5.2}
                  height={5.2}
                  transform={`rotate(45 ${cx} ${cy})`}
                  className="fill-background stroke-primary"
                  strokeWidth={1.3}
                  data-testid={`rung-unreliable-${p.idx}`}
                />
              )}
            </g>
          );
        })}

        {/* Eje X — número de peldaño. Con más de 6 se etiquetan los extremos y
            los pares, o se pisarían entre ellos. */}
        {curve.points.map((p, i) => {
          const dense = curve.points.length > 6;
          const show = !dense || i === 0 || i === curve.points.length - 1 || i % 2 === 1;
          if (!show) return null;
          return (
            <text
              key={`x-${p.idx}`}
              x={px(p.x)}
              y={H - 4}
              textAnchor="middle"
              className={cn(
                "text-[7px] tabular-nums",
                p.measured ? "fill-muted-foreground" : "fill-muted-foreground/50",
              )}
            >
              {p.idx}
              {p.measured && !p.densityReliable ? "*" : ""}
            </text>
          );
        })}
      </svg>

      {/* Los hechos, en texto. La gráfica se lee de un vistazo; esto es lo que
          se puede citar, copiar y leer con un lector de pantalla. */}
      <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] leading-tight text-muted-foreground">
        {curve.span !== null && (
          <span className="tabular-nums">
            recorrido{" "}
            <b className="font-semibold text-foreground">{formatSpan(curve.span)}</b>
          </span>
        )}
        {curve.biggestJump && (
          <span className="tabular-nums">
            · salto {curve.biggestJump.fromIdx}→{curve.biggestJump.toIdx}{" "}
            <b className="font-semibold text-foreground">
              {curve.biggestJump.delta > 0 ? "+" : ""}
              {formatSpan(curve.biggestJump.delta)}
            </b>
          </span>
        )}
        {curve.outlier && (
          <span className="tabular-nums">
            · se sale el peldaño{" "}
            <b className="font-semibold text-foreground">{curve.outlier.idx}</b>
          </span>
        )}
        {unmeasured.length > 0 && (
          <span className="tabular-nums">· sin medir: {unmeasured.join(", ")}</span>
        )}
        {/* Aquí había una nota en gris pequeño —«densidad no fiable en 1, 2, 3,
            …»— que en la práctica se disparaba en casi todos los niveles. El
            entrenador que revisó la app lo leyó como «nueve de mis diez niveles
            no son de fiar», sin ninguna acción que ofrecerle. El aviso se
            queda en la FORMA del punto (rombo hueco, `rung-unreliable-*`), que
            señala sin sermonear. */}
      </figcaption>
    </figure>
  );
}
